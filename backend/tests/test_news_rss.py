from unittest.mock import AsyncMock, MagicMock, patch
import httpx

from app.services.news_rss import clear_news_cache, parse_rss_xml

SAMPLE_RSS_XML = """<?xml version="1.0" encoding="UTF-8"?>
<rss version="2.0">
  <channel>
    <title>주요 뉴스 - Google 뉴스</title>
    <item>
      <title>첫 번째 뉴스 제목</title>
      <link>https://news.example.com/1</link>
      <pubDate>Fri, 04 Dec 2026 09:00:00 GMT</pubDate>
      <source>예시일보</source>
      <description><![CDATA[<ol><li><a href="https://news.example.com/1">첫 번째 관련 기사</a>&nbsp;&nbsp;<font color="#6f6f6f">예시일보</font></li></ol><script>alert(1)</script>]]></description>
    </item>
    <item>
      <title>두 번째 뉴스 제목</title>
      <link>https://news.example.com/2</link>
      <pubDate>Fri, 04 Dec 2026 08:30:00 GMT</pubDate>
      <description>&lt;p&gt;두 번째 기사 요약 본문입니다.&lt;/p&gt;</description>
    </item>
    <item><title>세 번째 뉴스</title><link>https://news.example.com/3</link></item>
    <item><title>네 번째 뉴스</title><link>https://news.example.com/4</link></item>
    <item><title>다섯 번째 뉴스</title><link>https://news.example.com/5</link></item>
    <item><title>여섯 번째 뉴스 (초과)</title><link>https://news.example.com/6</link></item>
  </channel>
</rss>
"""

SAMPLE_ATOM_XML = """<?xml version="1.0" encoding="UTF-8"?>
<feed xmlns="http://www.w3.org/2005/Atom">
  <title>Tech Feed</title>
  <entry>
    <title>Atom Entry 1</title>
    <link rel="alternate" href="https://atom.example.com/1" />
    <published>2026-12-04T01:00:00Z</published>
    <summary>Atom summary content</summary>
  </entry>
</feed>
"""


def test_parse_rss_xml_sanitizes_and_limits_items():
    parsed = parse_rss_xml(SAMPLE_RSS_XML, feed_url="https://example.com/rss", limit=5)
    assert parsed.feed_title == "주요 뉴스 - Google 뉴스"
    assert len(parsed.items) == 5
    first = parsed.items[0]
    assert first.title == "첫 번째 뉴스 제목"
    assert first.source == "예시일보"
    assert "alert(1)" not in first.summary
    assert len(first.related_links) == 1
    assert first.related_links[0].title == "첫 번째 관련 기사"
    assert first.related_links[0].source == "예시일보"
    assert parsed.items[1].summary == "두 번째 기사 요약 본문입니다."


def test_parse_atom_xml():
    parsed = parse_rss_xml(SAMPLE_ATOM_XML, feed_url="https://atom.example.com/feed", limit=5)
    assert parsed.feed_title == "Tech Feed"
    assert len(parsed.items) == 1
    assert parsed.items[0].title == "Atom Entry 1"
    assert parsed.items[0].summary == "Atom summary content"
    assert parsed.items[0].link == "https://atom.example.com/1"


def test_news_endpoint_requires_auth_and_returns_parsed_rss(client):
    assert client.get("/api/news/today").status_code == 401

    client.post(
        "/api/auth/register",
        json={
            "username": "newsuser",
            "name": "뉴스유저",
            "email": "news@example.com",
            "password": "Password!123",
        },
    )
    token = client.post(
        "/api/auth/login",
        json={"username": "newsuser", "password": "Password!123"},
    ).json()["access_token"]
    headers = {"Authorization": f"Bearer {token}"}

    clear_news_cache()
    mock_resp = MagicMock()
    mock_resp.text = SAMPLE_RSS_XML
    mock_resp.raise_for_status = MagicMock()

    mock_client = AsyncMock()
    mock_client.__aenter__.return_value = mock_client
    mock_client.get.return_value = mock_resp

    with patch("app.services.news_rss.httpx.AsyncClient", return_value=mock_client):
        r1 = client.get("/api/news/today", headers=headers)
        assert r1.status_code == 200
        body = r1.json()
        assert len(body["items"]) == 5
        assert body["items"][0]["title"] == "첫 번째 뉴스 제목"

        # Second call uses cache (no extra HTTP call)
        r2 = client.get("/api/news/today", headers=headers)
        assert r2.status_code == 200
        assert mock_client.get.call_count == 1

        # refresh=true bypasses cache
        r3 = client.get("/api/news/today?refresh=true", headers=headers)
        assert r3.status_code == 200
        assert mock_client.get.call_count == 2


def test_news_endpoint_handles_upstream_failure_gracefully(client):
    client.post(
        "/api/auth/register",
        json={
            "username": "newsfail",
            "name": "실패유저",
            "email": "newsfail@example.com",
            "password": "Password!123",
        },
    )
    token = client.post(
        "/api/auth/login",
        json={"username": "newsfail", "password": "Password!123"},
    ).json()["access_token"]

    clear_news_cache()
    mock_client = AsyncMock()
    mock_client.__aenter__.return_value = mock_client
    mock_client.get.side_effect = httpx.ConnectError("network down")

    with patch("app.services.news_rss.httpx.AsyncClient", return_value=mock_client):
        res = client.get(
            "/api/news/today",
            headers={"Authorization": f"Bearer {token}"},
        )
        assert res.status_code == 200
        data = res.json()
        assert data["items"] == []
        assert data["error"] is not None


def test_news_per_user_local_db_caches_across_relogins_and_refreshes_next_hour(
    client, monkeypatch
):
    from datetime import datetime
    from app.db import user_cache_db

    reg_a = client.post(
        "/api/auth/register",
        json={
            "username": "news_hourly_a",
            "name": "뉴스시간A",
            "email": "news_hourly_a@example.com",
            "password": "Password!123",
        },
    )
    assert reg_a.status_code == 201
    uid_a = reg_a.json()["id"]

    reg_b = client.post(
        "/api/auth/register",
        json={
            "username": "news_hourly_b",
            "name": "뉴스시간B",
            "email": "news_hourly_b@example.com",
            "password": "Password!123",
        },
    )
    assert reg_b.status_code == 201
    uid_b = reg_b.json()["id"]

    def _login(username: str) -> dict[str, str]:
        tok = client.post(
            "/api/auth/login",
            json={"username": username, "password": "Password!123"},
        ).json()["access_token"]
        return {"Authorization": f"Bearer {tok}"}

    fake_now = [datetime(2026, 12, 7, 9, 10, 0, tzinfo=user_cache_db.KST)]
    monkeypatch.setattr(user_cache_db, "current_kst_now", lambda: fake_now[0])

    clear_news_cache()
    mock_resp = MagicMock()
    mock_resp.text = SAMPLE_RSS_XML
    mock_resp.raise_for_status = MagicMock()

    mock_client = AsyncMock()
    mock_client.__aenter__.return_value = mock_client
    mock_client.get.return_value = mock_resp

    with patch("app.services.news_rss.httpx.AsyncClient", return_value=mock_client):
        # User A Login #1 at 09:10 -> fetches RSS (call #1)
        r1 = client.get("/api/news/today", headers=_login("news_hourly_a"))
        assert r1.status_code == 200
        assert r1.json()["cached"] is False
        assert r1.json()["hour_slot"] == "2026-12-07 09"
        assert mock_client.get.call_count == 1

        # User A Login #2 at 09:50 -> same hour slot -> served from user_{uid_a}.db (still call #1)
        fake_now[0] = datetime(2026, 12, 7, 9, 50, 0, tzinfo=user_cache_db.KST)
        r2 = client.get("/api/news/today", headers=_login("news_hourly_a"))
        assert r2.status_code == 200
        assert r2.json()["cached"] is True
        assert r2.json()["hour_slot"] == "2026-12-07 09"
        assert mock_client.get.call_count == 1

        # User B Login #1 at 09:50 -> independent user_{uid_b}.db (call #2)
        rb1 = client.get("/api/news/today", headers=_login("news_hourly_b"))
        assert rb1.status_code == 200
        assert rb1.json()["cached"] is False
        assert mock_client.get.call_count == 2

        assert user_cache_db.get_user_cache_db_path(uid_a).exists()
        assert user_cache_db.get_user_cache_db_path(uid_b).exists()

        # Hour advances to 10:05 -> User A fetches fresh RSS (call #3)
        fake_now[0] = datetime(2026, 12, 7, 10, 5, 0, tzinfo=user_cache_db.KST)
        r3 = client.get("/api/news/today", headers=_login("news_hourly_a"))
        assert r3.status_code == 200
        assert r3.json()["cached"] is False
        assert r3.json()["hour_slot"] == "2026-12-07 10"
        assert mock_client.get.call_count == 3
