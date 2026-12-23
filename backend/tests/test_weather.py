import pytest

from app.services import weather as weather_svc


def _register_and_login(client, username: str, email: str) -> dict[str, str]:
    reg = client.post(
        "/api/auth/register",
        json={
            "username": username,
            "name": f"사용자_{username}",
            "email": email,
            "password": "Password!123",
        },
    )
    assert reg.status_code == 201
    login = client.post(
        "/api/auth/login",
        json={"username": username, "password": "Password!123"},
    )
    assert login.status_code == 200
    token = login.json()["access_token"]
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture(autouse=True)
def reset_weather_cache():
    weather_svc.clear_weather_cache()
    yield
    weather_svc.clear_weather_cache()


def test_weather_requires_auth(client):
    res = client.get("/api/weather/today")
    assert res.status_code == 401


def test_weather_resolves_location_from_client_ip(client, monkeypatch):
    headers = _register_and_login(client, "weather_ip", "weather_ip@example.com")
    calls: list[tuple[str, dict]] = []

    class FakeResponse:
        def __init__(self, data: dict):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    class FakeIPClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, params=None):
            calls.append((url, dict(params or {})))
            if "ipwho.is" in url:
                return FakeResponse(
                    {
                        "success": True,
                        "ip": "211.36.132.10",
                        "country": "South Korea",
                        "region": "Seoul",
                        "city": "Seoul",
                        "latitude": 37.5665,
                        "longitude": 126.9780,
                    }
                )
            return FakeResponse(
                {
                    "current": {
                        "temperature_2m": 9.3,
                        "relative_humidity_2m": 52,
                        "apparent_temperature": 7.1,
                        "weather_code": 2,
                        "wind_speed_10m": 10.2,
                    },
                    "daily": {
                        "weather_code": [2],
                        "temperature_2m_max": [13.5],
                        "temperature_2m_min": [3.0],
                        "precipitation_probability_max": [20],
                    },
                }
            )

    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", FakeIPClient)

    res = client.get(
        "/api/weather/today",
        headers={**headers, "X-Forwarded-For": "211.36.132.10, 10.0.0.1"},
    )
    assert res.status_code == 200
    body = res.json()
    assert body["city"] == "서울"
    assert body["resolved_location"] == "서울특별시"
    assert body["location_source"] == "ip"
    assert body["condition"] == "구름 조금"
    assert body["temperature_c"] == 9.3
    assert any("ipwho.is/211.36.132.10" in u for u, _ in calls)
    forecast_call = next((p for u, p in calls if "open-meteo.com/v1/forecast" in u), None)
    assert forecast_call is not None
    assert abs(forecast_call["latitude"] - 37.5665) < 0.01


def test_weather_falls_back_to_suwon_when_ip_geolocation_fails(client, monkeypatch):
    headers = _register_and_login(client, "weather_suwon", "weather_suwon@example.com")
    forecast_calls: list[dict] = []

    class FakeResponse:
        def __init__(self, data: dict):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    class FakeFallbackClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, params=None):
            if "ipwho.is" in url or "ip-api.com" in url:
                raise RuntimeError("IP geo service unreachable")
            forecast_calls.append(dict(params or {}))
            return FakeResponse(
                {
                    "current": {
                        "temperature_2m": 7.5,
                        "relative_humidity_2m": 48,
                        "apparent_temperature": 5.2,
                        "weather_code": 0,
                        "wind_speed_10m": 8.4,
                    },
                    "daily": {
                        "weather_code": [0],
                        "temperature_2m_max": [12.4],
                        "temperature_2m_min": [1.2],
                        "precipitation_probability_max": [10],
                    },
                }
            )

    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", FakeFallbackClient)

    # 1) IP geolocation fails -> automatically falls back to 수원 (37.2636, 127.0286)
    res1 = client.get("/api/weather/today", headers=headers)
    assert res1.status_code == 200
    data1 = res1.json()
    assert data1["city"] == "수원"
    assert data1["resolved_location"] == "경기도 수원시"
    assert data1["location_source"] == "default_fallback"
    assert data1["condition"] == "맑음"
    assert data1["icon_key"] == "clear"
    assert data1["temperature_c"] == 7.5
    assert data1["temp_min_c"] == 1.2
    assert data1["temp_max_c"] == 12.4
    assert data1["humidity_pct"] == 48
    assert data1["precipitation_prob_pct"] == 10
    assert data1["source"] == "Open-Meteo"
    assert data1["error"] is None
    assert len(forecast_calls) == 1
    assert abs(forecast_calls[0]["latitude"] - 37.2636) < 0.01
    assert abs(forecast_calls[0]["longitude"] - 127.0286) < 0.01

    # 2) Second call hits TTL cache (no new forecast HTTP request)
    res2 = client.get("/api/weather/today", headers=headers)
    assert res2.status_code == 200
    assert len(forecast_calls) == 1

    # 3) refresh=true bypasses cache
    res3 = client.get("/api/weather/today?refresh=true", headers=headers)
    assert res3.status_code == 200
    assert len(forecast_calls) == 2


def test_weather_geocodes_custom_city_and_wttr_fallback(client, monkeypatch):
    headers = _register_and_login(client, "weather_geo", "weather_geo@example.com")

    class FakeResponse:
        def __init__(self, data: dict):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    class GeoClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, params=None):
            if "geocoding-api.open-meteo.com" in url:
                return FakeResponse(
                    {
                        "results": [
                            {
                                "name": "속초시",
                                "admin1": "강원특별자치도",
                                "country": "대한민국",
                                "latitude": 38.2070,
                                "longitude": 128.5918,
                            }
                        ]
                    }
                )
            return FakeResponse(
                {
                    "current": {
                        "temperature_2m": 4.0,
                        "relative_humidity_2m": 72,
                        "apparent_temperature": 1.5,
                        "weather_code": 61,
                        "wind_speed_10m": 15.0,
                    },
                    "daily": {
                        "weather_code": [61],
                        "temperature_2m_max": [7.0],
                        "temperature_2m_min": [2.0],
                        "precipitation_probability_max": [80],
                    },
                }
            )

    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", GeoClient)
    res = client.get("/api/weather/today?city=속초", headers=headers)
    assert res.status_code == 200
    body = res.json()
    assert body["city"] == "속초"
    assert body["location_source"] == "manual"
    assert "속초" in body["resolved_location"]
    assert body["condition"] == "비"
    assert body["icon_key"] == "rain"
    assert "우산" in body["advice"]

    # Simulate IP geo + Open-Meteo failure -> falls back cleanly to 수원 via wttr.in
    weather_svc.clear_weather_cache()

    class FallbackClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, params=None):
            if "ipwho.is" in url or "ip-api.com" in url or "open-meteo.com" in url:
                raise RuntimeError("Upstream timeout")
            return FakeResponse(
                {
                    "current_condition": [
                        {
                            "temp_C": "6",
                            "FeelsLikeC": "4",
                            "humidity": "55",
                            "windspeedKmph": "9",
                            "lang_ko": [{"value": "대체로 맑음"}],
                        }
                    ],
                    "weather": [{"mintempC": "0", "maxtempC": "11"}],
                }
            )

    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", FallbackClient)
    fb_res = client.get("/api/weather/today", headers=headers)
    assert fb_res.status_code == 200
    fb_body = fb_res.json()
    assert fb_body["city"] == "수원"
    assert fb_body["location_source"] == "default_fallback"
    assert fb_body["source"] == "wttr.in"
    assert fb_body["condition"] == "대체로 맑음"
    assert fb_body["temperature_c"] == 6.0


def test_weather_per_user_local_db_caches_across_relogins_and_refreshes_on_next_hour(
    client, monkeypatch
):
    import sqlite3
    from datetime import datetime
    from pathlib import Path
    from app.db import user_cache_db

    # Register User A and User B
    reg_a = client.post(
        "/api/auth/register",
        json={
            "username": "hourly_a",
            "name": "시간유저A",
            "email": "hourly_a@example.com",
            "password": "Password!123",
        },
    )
    assert reg_a.status_code == 201
    user_a_id = reg_a.json()["id"]

    reg_b = client.post(
        "/api/auth/register",
        json={
            "username": "hourly_b",
            "name": "시간유저B",
            "email": "hourly_b@example.com",
            "password": "Password!123",
        },
    )
    assert reg_b.status_code == 201
    user_b_id = reg_b.json()["id"]

    def _login(username: str) -> dict[str, str]:
        res = client.post(
            "/api/auth/login",
            json={"username": username, "password": "Password!123"},
        )
        assert res.status_code == 200
        return {"Authorization": f"Bearer {res.json()['access_token']}"}

    fake_now = [datetime(2026, 12, 7, 9, 5, 0, tzinfo=user_cache_db.KST)]
    monkeypatch.setattr(user_cache_db, "current_kst_now", lambda: fake_now[0])

    fetch_count = [0]

    class FakeResponse:
        def __init__(self, data: dict):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    class CountingWeatherClient:
        def __init__(self, **_kwargs):
            pass

        async def __aenter__(self):
            return self

        async def __aexit__(self, *_args):
            return False

        async def get(self, url, params=None):
            if "ipwho.is" in url or "ip-api.com" in url:
                raise RuntimeError("fallback to suwon")
            fetch_count[0] += 1
            return FakeResponse(
                {
                    "current": {
                        "temperature_2m": 5.0 + fetch_count[0],
                        "relative_humidity_2m": 50,
                        "apparent_temperature": 4.0,
                        "weather_code": 0,
                        "wind_speed_10m": 7.0,
                    },
                    "daily": {
                        "weather_code": [0],
                        "temperature_2m_max": [10.0],
                        "temperature_2m_min": [1.0],
                        "precipitation_probability_max": [10],
                    },
                }
            )

    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", CountingWeatherClient)

    # 1) User A Login #1 at 09:05 -> fetches from internet (call #1) and saves to user_{id_a}.db
    r1 = client.get("/api/weather/today", headers=_login("hourly_a"))
    assert r1.status_code == 200
    d1 = r1.json()
    assert d1["cached"] is False
    assert d1["hour_slot"] == "2026-12-07 09"
    assert d1["temperature_c"] == 6.0
    assert fetch_count[0] == 1

    # 2) User A re-logins at 09:25 and 09:58 (same hour slot) -> NO internet call!
    fake_now[0] = datetime(2026, 12, 7, 9, 25, 0, tzinfo=user_cache_db.KST)
    r2 = client.get("/api/weather/today", headers=_login("hourly_a"))
    assert r2.status_code == 200
    d2 = r2.json()
    assert d2["cached"] is True
    assert d2["hour_slot"] == "2026-12-07 09"
    assert d2["temperature_c"] == 6.0
    assert fetch_count[0] == 1

    fake_now[0] = datetime(2026, 12, 7, 9, 58, 0, tzinfo=user_cache_db.KST)
    r3 = client.get("/api/weather/today", headers=_login("hourly_a"))
    assert r3.status_code == 200
    assert r3.json()["cached"] is True
    assert fetch_count[0] == 1

    # 3) User B logs in at 09:58 -> separate user_{id_b}.db so User B fetches independently (call #2)
    rb1 = client.get("/api/weather/today", headers=_login("hourly_b"))
    assert rb1.status_code == 200
    assert rb1.json()["cached"] is False
    assert rb1.json()["temperature_c"] == 7.0
    assert fetch_count[0] == 2

    # User B re-login in same hour -> served from user_{id_b}.db (still call #2)
    rb2 = client.get("/api/weather/today", headers=_login("hourly_b"))
    assert rb2.status_code == 200
    assert rb2.json()["cached"] is True
    assert rb2.json()["temperature_c"] == 7.0
    assert fetch_count[0] == 2

    # Confirm two physically separate per-user SQLite DB files exist (and NOT in core DB)
    db_a = user_cache_db.get_user_cache_db_path(user_a_id)
    db_b = user_cache_db.get_user_cache_db_path(user_b_id)
    assert db_a.exists() and db_b.exists()
    assert db_a != db_b

    core_db_path = Path(__file__).resolve().parent / "pytest_test.db"
    core_conn = sqlite3.connect(core_db_path)
    try:
        core_tables = {
            row[0]
            for row in core_conn.execute(
                "SELECT name FROM sqlite_master WHERE type='table'"
            ).fetchall()
        }
        assert "hourly_cache" not in core_tables
    finally:
        core_conn.close()

    # 4) Hour changes to 10:02 -> User A re-fetches ONCE for the new hour slot (call #3)
    fake_now[0] = datetime(2026, 12, 7, 10, 2, 0, tzinfo=user_cache_db.KST)
    r4 = client.get("/api/weather/today", headers=_login("hourly_a"))
    assert r4.status_code == 200
    d4 = r4.json()
    assert d4["cached"] is False
    assert d4["hour_slot"] == "2026-12-07 10"
    assert d4["temperature_c"] == 8.0
    assert fetch_count[0] == 3

    # Re-login at 10:40 -> cached in new 10:00 hour slot (still call #3)
    fake_now[0] = datetime(2026, 12, 7, 10, 40, 0, tzinfo=user_cache_db.KST)
    r5 = client.get("/api/weather/today", headers=_login("hourly_a"))
    assert r5.status_code == 200
    assert r5.json()["cached"] is True
    assert r5.json()["hour_slot"] == "2026-12-07 10"
    assert fetch_count[0] == 3


def test_weather_helpers_wttr_icons_ip_api_fallback_and_mem_cache(monkeypatch):
    import asyncio
    from app.services import weather as weather_svc

    # _resolve_client_ip & _is_public_ip
    assert weather_svc.extract_client_ip("1.2.3.4, 5.6.7.8", None, None) == "1.2.3.4"
    assert weather_svc.extract_client_ip(None, "9.9.9.9", None) == "9.9.9.9"
    assert weather_svc.extract_client_ip(None, None, "127.0.0.1") == "127.0.0.1"
    assert weather_svc.extract_client_ip(None, None, None) is None
    assert weather_svc._is_public_ip(None) is False
    assert weather_svc._is_public_ip("not-an-ip") is False
    assert weather_svc._is_public_ip("127.0.0.1") is False
    assert weather_svc._is_public_ip("8.8.8.8") is True

    # _normalize_ip_city_display
    assert weather_svc._normalize_ip_city_display("Suwon-si")[0] == "수원"
    assert weather_svc._normalize_ip_city_display("서울특별시")[0] == "서울"
    city_f, res_f = weather_svc._normalize_ip_city_display("Tokyo", "Kanto", "Japan")
    assert city_f == "Tokyo" and "Japan" in res_f and "Kanto" in res_f
    assert weather_svc._normalize_ip_city_display("Paris", "Paris", "France")[1] == "France Paris"

    # _wmo_to_korean
    for code, expected_icon in [
        (None, "partly_cloudy"),
        (0, "clear"),
        (2, "partly_cloudy"),
        (3, "cloudy"),
        (45, "fog"),
        (51, "rain"),
        (61, "rain"),
        (71, "snow"),
        (80, "rain"),
        (95, "thunder"),
        (999, "cloudy"),
    ]:
        assert weather_svc._wmo_to_korean(code)[1] == expected_icon

    # _build_weather_advice & _build_summary
    assert "우산" in weather_svc._build_weather_advice("rain", 20, 10)
    assert "눈" in weather_svc._build_weather_advice("snow", 0, 10)
    assert "쌀쌀" in weather_svc._build_weather_advice("clear", 1, 0)
    assert "수분" in weather_svc._build_weather_advice("clear", 30, 0)
    assert "안개" in weather_svc._build_weather_advice("fog", 15, 0)
    assert "무난" in weather_svc._build_weather_advice("clear", 18, 10)
    assert weather_svc._build_summary("서울", "맑음", None, None, None) == "오늘 서울 날씨는 맑음입니다."
    assert "15.0°C" in weather_svc._build_summary("서울", "맑음", 15.0, None, None)

    # _resolve_location_from_ip: secondary ip-api.com fallback + cache hit
    class _FakeResp:
        def __init__(self, data):
            self._data = data

        def raise_for_status(self):
            return None

        def json(self):
            return self._data

    class _IpApiClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None):
            if "ipwho.is" in url:
                raise RuntimeError("primary down")
            return _FakeResp({"status": "success", "city": "부산광역시", "regionName": "부산", "country": "KR", "lat": 35.1, "lon": 129.0})

    weather_svc.clear_weather_cache()
    loc1 = asyncio.run(weather_svc._resolve_location_from_ip(_IpApiClient(), "8.8.8.8", force_refresh=True))
    assert loc1 is not None and loc1[0] == "부산"
    loc2 = asyncio.run(weather_svc._resolve_location_from_ip(_IpApiClient(), "8.8.8.8", force_refresh=False))
    assert loc2 == loc1

    # _fetch_from_wttr icon keyword branches + empty current_condition
    for desc, expected_icon in [
        ("thunderstorm", "thunder"),
        ("light snow", "snow"),
        ("rain shower", "rain"),
        ("mist", "fog"),
        ("sunny", "clear"),
        ("partly cloudy", "partly_cloudy"),
        ("overcast", "cloudy"),
    ]:
        class _WttrClient:
            def __init__(self, d):
                self.d = d

            async def get(self, url, params=None):
                return _FakeResp({
                    "current_condition": [{"temp_C": "bad", "FeelsLikeC": "10", "humidity": "bad", "windspeedKmph": "5", "weatherDesc": [{"value": self.d}]}],
                    "weather": [{"mintempC": "1", "maxtempC": "9"}],
                })

        wr = asyncio.run(weather_svc._fetch_from_wttr(_WttrClient(desc), "서울", location_source="manual"))
        assert wr is not None and wr.icon_key == expected_icon

    class _EmptyWttrClient:
        async def get(self, url, params=None):
            return _FakeResp({"current_condition": []})

    assert asyncio.run(weather_svc._fetch_from_wttr(_EmptyWttrClient(), "서울", location_source="manual")) is None

    # fetch_today_weather with user_id=None (in-memory cache + total failure error response)
    class _FailAllClient:
        async def __aenter__(self):
            return self

        async def __aexit__(self, *args):
            return False

        async def get(self, url, params=None):
            raise RuntimeError("all down")

    weather_svc.clear_weather_cache()
    monkeypatch.setattr(weather_svc.httpx, "AsyncClient", lambda **kw: _FailAllClient())
    fail_res = asyncio.run(weather_svc.fetch_today_weather(city="수원", user_id=None, force_refresh=True))
    assert fail_res.condition == "조회 실패" and fail_res.error
