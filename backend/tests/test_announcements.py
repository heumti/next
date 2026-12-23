import os


def _register(client, username, email, password="Password!123"):
    res = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": username,
            "email": email,
            "password": password,
        },
    )
    assert res.status_code == 201, res.text
    return res.json()


def _login(client, username, password="Password!123"):
    res = client.post(
        "/api/auth/login",
        json={"username": username, "password": password},
    )
    assert res.status_code == 200, res.text
    return {"Authorization": f"Bearer {res.json()['access_token']}"}


def test_announcements_admin_crud_and_active_visibility(client):
    _register(client, "ann_user", "ann_user@example.com")
    user_headers = _login(client, "ann_user")

    admin_user = os.getenv("ADMIN_USERNAME", "admin")
    admin_pass = os.getenv("ADMIN_PASSWORD", "")
    admin_headers = _login(client, admin_user, admin_pass)

    # Unauthenticated blocked
    assert client.get("/api/announcements/active").status_code == 401

    # Normal user blocked from admin announcement endpoints
    assert client.get("/api/admin/announcements", headers=user_headers).status_code == 403
    assert (
        client.post(
            "/api/admin/announcements",
            json={"title": "권한없음", "content": "테스트"},
            headers=user_headers,
        ).status_code
        == 403
    )

    # Admin creates active and inactive announcements
    r1 = client.post(
        "/api/admin/announcements",
        json={"title": "정기 점검 안내", "content": "토요일 오전 2시 점검", "is_active": True},
        headers=admin_headers,
    )
    assert r1.status_code == 201, r1.text
    ann_active_id = r1.json()["id"]

    r2 = client.post(
        "/api/admin/announcements",
        json={"title": "비공개 초안", "content": "아직 미노출", "is_active": False},
        headers=admin_headers,
    )
    assert r2.status_code == 201, r2.text
    ann_hidden_id = r2.json()["id"]

    # Normal user sees only active announcement
    active = client.get("/api/announcements/active", headers=user_headers)
    assert active.status_code == 200
    titles = [a["title"] for a in active.json()]
    assert titles == ["정기 점검 안내"]

    # Admin updates active announcement & activates hidden one
    upd = client.patch(
        f"/api/admin/announcements/{ann_active_id}",
        json={"title": "정기 점검 완료", "is_active": True},
        headers=admin_headers,
    )
    assert upd.status_code == 200
    assert upd.json()["title"] == "정기 점검 완료"

    upd2 = client.patch(
        f"/api/admin/announcements/{ann_hidden_id}",
        json={"is_active": True},
        headers=admin_headers,
    )
    assert upd2.status_code == 200
    assert len(client.get("/api/announcements/active", headers=user_headers).json()) == 2

    # Admin deletes announcement
    d = client.delete(f"/api/admin/announcements/{ann_active_id}", headers=admin_headers)
    assert d.status_code == 200
    remaining = [a["title"] for a in client.get("/api/announcements/active", headers=user_headers).json()]
    assert remaining == ["비공개 초안"]


def test_admin_can_create_user_and_normal_user_cannot(client):
    _register(client, "nonadmin_c", "nonadmin_c@example.com")
    user_headers = _login(client, "nonadmin_c")

    admin_user = os.getenv("ADMIN_USERNAME", "admin")
    admin_pass = os.getenv("ADMIN_PASSWORD", "")
    admin_headers = _login(client, admin_user, admin_pass)

    payload = {
        "username": "created_by_admin",
        "name": "관리자등록",
        "email": "created_by_admin@example.com",
        "password": "Password!123",
        "role": "USER",
    }
    assert client.post("/api/admin/users", json=payload, headers=user_headers).status_code == 403

    created = client.post("/api/admin/users", json=payload, headers=admin_headers)
    assert created.status_code == 201, created.text
    assert created.json()["username"] == "created_by_admin"

    # Duplicate username rejected
    assert client.post("/api/admin/users", json=payload, headers=admin_headers).status_code == 409

    # Created user can log in
    assert _login(client, "created_by_admin", "Password!123")
