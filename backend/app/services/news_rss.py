import hashlib
import html
import re
import time
import xml.etree.ElementTree as ET
from datetime import datetime, timedelta, timezone
from email.utils import parsedate_to_datetime
from html.parser import HTMLParser
from typing import Optional

import httpx

from app.core.config import get_settings
from app.db.user_cache_db import (
    clear_all_user_cache_dbs,
    current_kst_now,
    get_current_hour_slot,
    get_user_cache_lock,
    read_user_hourly_cache,
    write_user_hourly_cache,
)
from app.schemas.news import NewsItem, RelatedNewsLink, TodayNewsResponse

KST = timezone(timedelta(hours=9))
DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/rss+xml, application/atom+xml, application/xml, text/xml;q=0.9, */*;q=0.8",
}

_NEWS_CACHE: dict[tuple[str, int], tuple[float, TodayNewsResponse]] = {}


class _RSSHtmlExtractor(HTMLParser):
    """Safely extracts plain text and optional link items from RSS HTML descriptions."""

    def __init__(self) -> None:
        super().__init__(convert_charrefs=True)
        self._skip_depth = 0
        self._chunks: list[str] = []
        self._in_li = False
        self._in_a = False
        self._current_href: Optional[str] = None
        self._current_a_text: list[str] = []
        self._current_li_extra: list[str] = []
        self.related_links: list[RelatedNewsLink] = []

    def handle_starttag(self, tag: str, attrs: list[tuple[str, Optional[str]]]) -> None:
        t = tag.lower()
        if t in ("script", "style"):
            self._skip_depth += 1
            return
        if self._skip_depth:
            return

        if t == "li":
            self._in_li = True
            self._current_href = None
            self._current_a_text = []
            self._current_li_extra = []
            self._chunks.append("\n• ")
        elif t in ("p", "div", "br"):
            self._chunks.append("\n")
        elif t == "a" and self._in_li:
            self._in_a = True
            attr_dict = dict(attrs)
            href = (attr_dict.get("href") or "").strip()
            if href.startswith(("http://", "https://")):
                self._current_href = href

    def handle_endtag(self, tag: str) -> None:
        t = tag.lower()
        if t in ("script", "style") and self._skip_depth > 0:
            self._skip_depth -= 1
            return
        if self._skip_depth:
            return

        if t == "a" and self._in_a:
            self._in_a = False
        elif t == "li" and self._in_li:
            title = " ".join("".join(self._current_a_text).split())
            source = " ".join("".join(self._current_li_extra).split()) or None
            if title:
                self.related_links.append(
                    RelatedNewsLink(
                        title=title,
                        source=source,
                        link=self._current_href,
                    )
                )
            self._in_li = False
            self._chunks.append("\n")
        elif t in ("p", "div"):
            self._chunks.append("\n")

    def handle_data(self, data: str) -> None:
        if self._skip_depth:
            return
        cleaned = data.replace("\xa0", " ")
        self._chunks.append(cleaned)
        if self._in_li:
            if self._in_a:
                self._current_a_text.append(cleaned)
            else:
                self._current_li_extra.append(cleaned)

    def get_text(self) -> str:
        raw = "".join(self._chunks)
        lines = [" ".join(line.split()) for line in raw.splitlines()]
        non_empty = [line for line in lines if line]
        return "\n".join(non_empty).strip()


def _extract_summary_and_links(raw_html: str) -> tuple[str, list[RelatedNewsLink]]:
    if not raw_html:
        return "", []
    unescaped = html.unescape(raw_html)
    parser = _RSSHtmlExtractor()
    parser.feed(unescaped)
    parser.close()
    text = parser.get_text()
    return text, parser.related_links


def _format_pub_date(raw_date: Optional[str]) -> Optional[str]:
    if not raw_date or not raw_date.strip():
        return None
    raw = raw_date.strip()
    dt: Optional[datetime] = None
    try:
        dt = parsedate_to_datetime(raw)
    except Exception:
        try:
            dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        except Exception:
            return raw
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(KST).strftime("%Y-%m-%d %H:%M")


def _local_name(tag: str) -> str:
    return tag.rsplit("}", 1)[-1] if "}" in tag else tag


def _find_child_text(elem: ET.Element, *names: str) -> Optional[str]:
    for child in elem:
        if _local_name(child.tag) in names:
            if child.text and child.text.strip():
                return child.text.strip()
    return None


def _make_item_id(title: str, link: str, idx: int) -> str:
    digest = hashlib.sha256(f"{idx}:{title}:{link}".encode("utf-8")).hexdigest()[:12]
    return f"news-{digest}"


def parse_rss_xml(xml_text: str, feed_url: str, limit: int = 5) -> TodayNewsResponse:
    root = ET.fromstring(xml_text)
    root_name = _local_name(root.tag).lower()
    items: list[NewsItem] = []
    feed_title = "오늘의 뉴스"

    if root_name == "rss" or root.find("channel") is not None:
        channel = root.find("channel")
        if channel is None:
            channel = root
        feed_title = _find_child_text(channel, "title") or feed_title

        for idx, entry in enumerate(channel.findall("item")[:limit]):
            raw_title = _find_child_text(entry, "title") or "제목 없음"
            title = html.unescape(re.sub(r"\s+", " ", raw_title)).strip()
            link = _find_child_text(entry, "link") or ""
            source = _find_child_text(entry, "source")
            pub_raw = _find_child_text(entry, "pubDate", "date")
            raw_desc = (
                _find_child_text(entry, "encoded", "content", "description") or ""
            )

            summary, related_links = _extract_summary_and_links(raw_desc)
            if not summary:
                summary = title

            items.append(
                NewsItem(
                    id=_make_item_id(title, link, idx),
                    title=title,
                    summary=summary,
                    link=link,
                    source=source,
                    published_at=_format_pub_date(pub_raw),
                    related_links=related_links,
                )
            )
    elif root_name == "feed":
        feed_title = _find_child_text(root, "title") or feed_title
        entries = [c for c in root if _local_name(c.tag) == "entry"]
        for idx, entry in enumerate(entries[:limit]):
            raw_title = _find_child_text(entry, "title") or "제목 없음"
            title = html.unescape(re.sub(r"\s+", " ", raw_title)).strip()

            link = ""
            for child in entry:
                if _local_name(child.tag) == "link":
                    href = child.attrib.get("href", "").strip()
                    rel = child.attrib.get("rel", "alternate")
                    if href and rel in ("alternate", ""):
                        link = href
                        break
                    if href and not link:
                        link = href

            pub_raw = _find_child_text(entry, "published", "updated")
            raw_desc = _find_child_text(entry, "content", "summary") or ""
            summary, related_links = _extract_summary_and_links(raw_desc)
            if not summary:
                summary = title

            items.append(
                NewsItem(
                    id=_make_item_id(title, link, idx),
                    title=title,
                    summary=summary,
                    link=link,
                    source=feed_title,
                    published_at=_format_pub_date(pub_raw),
                    related_links=related_links,
                )
            )

    return TodayNewsResponse(
        feed_title=feed_title,
        feed_url=feed_url,
        fetched_at=datetime.now(timezone.utc),
        items=items,
    )


def clear_news_cache() -> None:
    _NEWS_CACHE.clear()
    clear_all_user_cache_dbs()


async def fetch_today_news(
    force_refresh: bool = False,
    user_id: Optional[int] = None,
) -> TodayNewsResponse:
    settings = get_settings()
    feed_url = settings.RSS_FEED_URL.strip()
    limit = max(1, min(20, settings.RSS_NEWS_LIMIT))
    db_cache_key = f"news:{feed_url}:{limit}"

    if user_id is not None:
        async with get_user_cache_lock(user_id, db_cache_key):
            return await _fetch_today_news_impl(
                feed_url=feed_url,
                limit=limit,
                db_cache_key=db_cache_key,
                force_refresh=force_refresh,
                user_id=user_id,
            )
    return await _fetch_today_news_impl(
        feed_url=feed_url,
        limit=limit,
        db_cache_key=db_cache_key,
        force_refresh=force_refresh,
        user_id=None,
    )


async def _fetch_today_news_impl(
    feed_url: str,
    limit: int,
    db_cache_key: str,
    force_refresh: bool,
    user_id: Optional[int],
) -> TodayNewsResponse:
    settings = get_settings()
    hour_slot = get_current_hour_slot()

    stale_db_payload: Optional[dict] = None
    stale_db_slot: Optional[str] = None

    if user_id is not None:
        cached_payload, is_same_hour, stored_slot = read_user_hourly_cache(
            user_id=user_id,
            cache_key=db_cache_key,
            current_hour_slot=hour_slot,
        )
        if cached_payload is not None:
            stale_db_payload = cached_payload
            stale_db_slot = stored_slot
            if not force_refresh and is_same_hour:
                restored = TodayNewsResponse(**cached_payload)
                restored.cached = True
                restored.hour_slot = stored_slot or hour_slot
                return restored
    else:
        ttl = max(0, settings.RSS_CACHE_TTL_SECONDS)
        cache_key = (feed_url, limit)
        now_mono = time.monotonic()
        cached = _NEWS_CACHE.get(cache_key)
        if not force_refresh and cached is not None:
            cached_at, cached_res = cached
            if (now_mono - cached_at) < ttl:
                return cached_res

    try:
        async with httpx.AsyncClient(
            timeout=8.0,
            follow_redirects=True,
            headers=DEFAULT_HEADERS,
        ) as client:
            response = await client.get(feed_url)
            response.raise_for_status()

        parsed = parse_rss_xml(response.text, feed_url=feed_url, limit=limit)
        parsed.cached = False
        parsed.hour_slot = hour_slot

        if user_id is not None:
            write_user_hourly_cache(
                user_id=user_id,
                cache_key=db_cache_key,
                category="news",
                hour_slot=hour_slot,
                fetched_at=current_kst_now().isoformat(),
                payload=parsed.model_dump(mode="json"),
            )
        else:
            _NEWS_CACHE[(feed_url, limit)] = (time.monotonic(), parsed)
        return parsed
    except Exception as exc:
        if user_id is not None and stale_db_payload is not None:
            restored = TodayNewsResponse(**stale_db_payload)
            restored.cached = True
            restored.hour_slot = stale_db_slot
            return restored
        if user_id is None:
            cached = _NEWS_CACHE.get((feed_url, limit))
            if cached is not None:
                return cached[1]
        return TodayNewsResponse(
            feed_title="오늘의 뉴스",
            feed_url=feed_url,
            fetched_at=datetime.now(timezone.utc),
            items=[],
            cached=False,
            hour_slot=hour_slot,
            error=f"오늘의 뉴스 피드를 불러오지 못했습니다. ({type(exc).__name__})",
        )
