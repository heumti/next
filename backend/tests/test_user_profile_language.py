"""English name + gender on the account, and how the language study apps use them."""

import pytest


def _register(client, username: str, **extra):
    return client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": "홍길동",
            "email": f"{username}@example.com",
            "password": "Password!123",
            **extra,
        },
    )


def _login(client, username: str) -> dict[str, str]:
    res = client.post("/api/auth/login", json={"username": username, "password": "Password!123"})
    assert res.status_code == 200
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_register_stores_english_name_and_gender(client):
    res = _register(client, "profile_reg_user", name_en="  Gildong   Hong ", gender="male")
    assert res.status_code == 201
    body = res.json()
    assert body["name_en"] == "Gildong Hong"
    assert body["gender"] == "male"
    me = client.get("/api/auth/me", headers=_login(client, "profile_reg_user")).json()
    assert me["name_en"] == "Gildong Hong" and me["gender"] == "male"


@pytest.mark.parametrize("bad", [{"name_en": "홍길동"}, {"name_en": "Hong1"}, {"gender": "other"}])
def test_register_rejects_invalid_english_profile(client, bad):
    res = _register(client, f"profile_bad_{abs(hash(str(bad))) % 10000}", **bad)
    assert res.status_code == 422


def test_existing_accounts_can_set_english_name_and_gender(client):
    assert _register(client, "profile_old_user").status_code == 201
    headers = _login(client, "profile_old_user")
    me = client.get("/api/auth/me", headers=headers).json()
    assert me["name_en"] is None and me["gender"] is None

    res = client.patch("/api/auth/me", json={"name_en": "Jane O'Neil", "gender": "female"}, headers=headers)
    assert res.status_code == 200
    assert res.json()["name_en"] == "Jane O'Neil" and res.json()["gender"] == "female"
    # Fields left out stay unchanged
    res = client.patch("/api/auth/me", json={"gender": "male"}, headers=headers)
    assert res.json()["name_en"] == "Jane O'Neil" and res.json()["gender"] == "male"
    assert client.patch("/api/auth/me", json={"name_en": "제인"}, headers=headers).status_code == 422


def _start(client, headers, app: str, location_id: str, situation_id: str) -> dict:
    init = client.post(f"/api/ai-apps/{app}/run", json={"action": "init"}, headers=headers).json()["result"]
    locs = {loc["id"]: loc for loc in init["locations"]}
    sit = next(s for s in locs[location_id]["situations"] if s["id"] == situation_id)
    res = client.post(
        f"/api/ai-apps/{app}/run",
        json={"action": "start_conversation", "location_id": location_id, "situation": sit},
        headers=headers,
    )
    assert res.status_code == 200
    return res.json()["result"]


@pytest.mark.parametrize("app", ["app-11", "app-13", "app-14", "app-15"])
def test_study_apps_use_english_name(client, app):
    username = f"profile_name_{app}"
    assert _register(client, username, name_en="Gildong Hong", gender="male").status_code == 201
    headers = _login(client, username)
    init = client.post(f"/api/ai-apps/{app}/run", json={"action": "init"}, headers=headers).json()["result"]
    assert init["learner_name"] == "Gildong Hong"


def test_male_learner_gets_female_date_partner_and_male_voice(client):
    assert _register(client, "profile_male_user", name_en="Tom Kim", gender="male").status_code == 201
    headers = _login(client, "profile_male_user")

    date = _start(client, headers, "app-11", "airport", "airport_6")
    assert date["situation"]["partner_tone"] == "date"
    assert date["situation"]["partner_gender"] == "female"
    assert date["situation"]["learner_gender"] == "male"

    # airport_5 depicts a female shopper, but the account gender wins for the learner voice
    duty_free = _start(client, headers, "app-11", "airport", "airport_5")
    assert duty_free["situation"]["learner_gender"] == "male"
    # Non-date partners keep their role-based gender (immigration officer = male)
    immigration = _start(client, headers, "app-14", "airport", "airport_2")
    assert immigration["situation"]["partner_gender"] == "male"
    assert immigration["situation"]["learner_gender"] == "male"


def test_female_learner_gets_male_date_partner_and_female_voice(client):
    assert _register(client, "profile_female_user", name_en="Mina Lee", gender="female").status_code == 201
    headers = _login(client, "profile_female_user")

    date = _start(client, headers, "app-13", "restaurant", "restaurant_6")
    assert date["situation"]["partner_tone"] == "date"
    assert date["situation"]["partner_gender"] == "male"
    assert date["situation"]["learner_gender"] == "female"

    check_in = _start(client, headers, "app-15", "airport", "airport_1")
    assert check_in["situation"]["learner_gender"] == "female"


def test_admin_can_edit_english_name_and_gender(client):
    from app.db.database import SessionLocal
    from app.models.user import User

    assert _register(client, "profile_admin_target").status_code == 201
    assert _register(client, "profile_admin_actor").status_code == 201
    with SessionLocal() as db:
        actor = db.query(User).filter(User.username == "profile_admin_actor").one()
        actor.role = "ADMIN"
        target_id = db.query(User).filter(User.username == "profile_admin_target").one().id
        db.commit()
    headers = _login(client, "profile_admin_actor")
    res = client.patch(
        f"/api/admin/users/{target_id}", json={"name_en": "Ann Park", "gender": "female"}, headers=headers
    )
    assert res.status_code == 200
    assert res.json()["name_en"] == "Ann Park" and res.json()["gender"] == "female"
