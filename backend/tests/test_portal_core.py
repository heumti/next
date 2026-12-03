from datetime import datetime, timedelta, timezone
import pytest
from pydantic import ValidationError

from app.core.config import Settings
from app.db.seed import build_service_catalog
from app.db.database import SessionLocal
from app.models.usage import ServiceUsageLog, UserServiceStat


def _auth_header(token: str) -> dict[str, str]:
    return {"Authorization": f"Bearer {token}"}


def _register_and_login(client, username: str, name: str, email: str, password: str = "Pass!1234"):
    reg = client.post(
        "/api/auth/register",
        json={"username": username, "name": name, "email": email, "password": password},
    )
    assert reg.status_code == 201, reg.text
    login = client.post(
        "/api/auth/login",
        json={"username": username, "password": password},
    )
    assert login.status_code == 200, login.text
    return login.json()["access_token"], login.json()["user"]


def test_config_rejects_placeholder_secrets():
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            OPENAI_API_KEY="sk-your-openai-api-key-here",
            JWT_SECRET_KEY="valid-secret",
            ADMIN_PASSWORD="valid-password",
        )
    with pytest.raises(ValidationError):
        Settings(
            _env_file=None,
            OPENAI_API_KEY="sk-valid",
            JWT_SECRET_KEY="valid-secret",
            ADMIN_PASSWORD="change-this-strong-admin-password",
        )


def test_unauthenticated_access_blocked(client):
    assert client.get("/api/services/dashboard").status_code == 401
    assert client.get("/api/auth/me").status_code == 401
    assert client.post("/api/usage/start", json={"service_id": 1}).status_code == 401
    assert client.get("/api/admin/users").status_code == 401


def test_registration_duplicate_email_and_blocklist(client):
    # Admin login
    admin_login = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "PytestAdmin!123"},
    )
    assert admin_login.status_code == 200
    admin_token = admin_login.json()["access_token"]

    # Register user 1
    token1, _ = _register_and_login(client, "user1", "홍길동", "Hong@Example.com")

    # Regular user cannot access admin routes
    assert client.get("/api/admin/users", headers=_auth_header(token1)).status_code == 403

    # Duplicate email with different case and different username -> 409
    dup_email = client.post(
        "/api/auth/register",
        json={
            "username": "user2",
            "name": "김철수",
            "email": "hong@example.com",
            "password": "Pass!1234",
        },
    )
    assert dup_email.status_code == 409

    # Block exact email & domain
    b1 = client.post(
        "/api/admin/blocked-emails",
        headers=_auth_header(admin_token),
        json={"email_pattern": "bad@spam.com", "match_type": "EXACT", "reason": "abuse"},
    )
    assert b1.status_code == 201
    b2 = client.post(
        "/api/admin/blocked-emails",
        headers=_auth_header(admin_token),
        json={"email_pattern": "@temp-mail.org", "match_type": "DOMAIN", "reason": "disposable"},
    )
    assert b2.status_code == 201

    # Blocked exact email rejected with 403
    r_bad = client.post(
        "/api/auth/register",
        json={"username": "baduser", "name": "Bad", "email": "BAD@spam.com", "password": "Pass!1234"},
    )
    assert r_bad.status_code == 403

    # Blocked domain rejected with 403
    r_dom = client.post(
        "/api/auth/register",
        json={"username": "domuser", "name": "Dom", "email": "anyone@temp-mail.org", "password": "Pass!1234"},
    )
    assert r_dom.status_code == 403

    # Unblock and verify registration succeeds
    del_res = client.delete(
        f"/api/admin/blocked-emails/{b1.json()['id']}",
        headers=_auth_header(admin_token),
    )
    assert del_res.status_code == 200
    r_ok = client.post(
        "/api/auth/register",
        json={"username": "baduser", "name": "OkNow", "email": "bad@spam.com", "password": "Pass!1234"},
    )
    assert r_ok.status_code == 201


def test_admin_user_update_delete_and_cascade(client):
    admin_login = client.post(
        "/api/auth/login",
        json={"username": "admin", "password": "PytestAdmin!123"},
    )
    admin_token = admin_login.json()["access_token"]
    admin_id = admin_login.json()["user"]["id"]

    u1_token, u1 = _register_and_login(client, "u1", "유저1", "u1@example.com")
    _, u2 = _register_and_login(client, "u2", "유저2", "u2@example.com")

    # Duplicate email update -> 409
    bad_patch = client.patch(
        f"/api/admin/users/{u1['id']}",
        headers=_auth_header(admin_token),
        json={"email": "u2@example.com"},
    )
    assert bad_patch.status_code == 409

    # Valid update
    ok_patch = client.patch(
        f"/api/admin/users/{u1['id']}",
        headers=_auth_header(admin_token),
        json={"name": "변경된유저1", "email": "u1_new@example.com"},
    )
    assert ok_patch.status_code == 200
    assert ok_patch.json()["name"] == "변경된유저1"
    assert ok_patch.json()["email"] == "u1_new@example.com"

    # Record usage for u1
    dash = client.get("/api/services/dashboard", headers=_auth_header(u1_token)).json()
    svc_id = dash["all_services"][0]["id"]
    start_res = client.post(
        "/api/usage/start",
        headers=_auth_header(u1_token),
        json={"service_id": svc_id},
    )
    assert start_res.status_code == 200

    # Admin cannot delete self
    assert (
        client.delete(f"/api/admin/users/{admin_id}", headers=_auth_header(admin_token)).status_code
        == 400
    )

    # Delete u1 -> invalidates u1 token & cascades usage records
    del_u1 = client.delete(f"/api/admin/users/{u1['id']}", headers=_auth_header(admin_token))
    assert del_u1.status_code == 200

    assert client.get("/api/auth/me", headers=_auth_header(u1_token)).status_code == 401
    db = SessionLocal()
    try:
        assert db.query(ServiceUsageLog).filter(ServiceUsageLog.user_id == u1["id"]).count() == 0
        assert db.query(UserServiceStat).filter(UserServiceStat.user_id == u1["id"]).count() == 0
    finally:
        db.close()


def test_usage_tracking_and_recommendations(client):
    token_a, user_a = _register_and_login(client, "usera", "유저A", "a@example.com")
    token_b, user_b = _register_and_login(client, "userb", "유저B", "b@example.com")

    dash = client.get("/api/services/dashboard", headers=_auth_header(token_a)).json()
    assert len(dash["personal_top3"]) == 3
    assert len(dash["global_top3"]) == 3
    assert len(dash["all_services"]) == len(build_service_catalog(include_fixtures=True))
    assert all(item["is_fallback"] for item in dash["personal_top3"])

    svcs = {s["slug"]: s["id"] for s in dash["all_services"]}

    # User A uses fx-05, fx-06, fx-07 heavily
    for slug in ["fx-05", "fx-05", "fx-06", "fx-07"]:
        res = client.post(
            "/api/usage/start",
            headers=_auth_header(token_a),
            json={"service_id": svcs[slug]},
        )
        sid = res.json()["session_id"]
        # Simulate 30s elapsed in DB to test duration scoring deterministically
        db = SessionLocal()
        try:
            log = db.query(ServiceUsageLog).filter(ServiceUsageLog.id == sid).first()
            log.clicked_at = datetime.now(timezone.utc) - timedelta(seconds=30)
            db.commit()
        finally:
            db.close()
        end_res = client.post(
            "/api/usage/end",
            headers=_auth_header(token_a),
            json={"session_id": sid},
        )
        assert end_res.status_code == 200
        assert end_res.json()["duration_seconds"] >= 30
        assert end_res.json()["status"] == "CLOSED"

    # User B only uses fx-02
    res_b = client.post(
        "/api/usage/start",
        headers=_auth_header(token_b),
        json={"service_id": svcs["fx-02"]},
    )
    sid_b = res_b.json()["session_id"]
    client.post("/api/usage/end", headers=_auth_header(token_b), json={"session_id": sid_b})

    dash_b = client.get("/api/services/dashboard", headers=_auth_header(token_b)).json()
    assert dash_b["personal_top3"][0]["slug"] == "fx-02"
    assert dash_b["personal_top3"][0]["is_fallback"] is False
    assert dash_b["global_top3"][0]["slug"] == "fx-05"
