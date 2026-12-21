"""공공데이터포털(data.go.kr) API 부르기.

- 두루누비(둘레길), 국문 관광정보(사진), 관광사진 정보(사진 보충), 기상청 단기예보(날씨)
- 인증키는 backend/.env 에서 API 마다 따로 읽어요.
    GREENWAYS_DURUNUBI_KEY (두루누비) · GREENWAYS_TOUR_KEY (국문 관광정보)
    GREENWAYS_PHOTO_KEY (관광사진) · GREENWAYS_WEATHER_KEY (기상청 단기예보)
  PHOTO · WEATHER 키가 비어 있으면 TOUR 키를 같이 써요.
  예전 이름 GREENWAYS_DATA_KEY 하나만 있어도 모든 API 에 그 키를 써요.
- 키가 없으면 아무것도 부르지 않고 예시 데이터를 써요. → 테스트에서도 외부 API 를 부르지 않아요.
- 모두 무료 API 예요. 하루 사용 횟수를 넘으면 그날만 멈추고 요금은 없어요.
"""

import asyncio
import json
import math
import os
import re
import time
from datetime import datetime, timedelta, timezone
from typing import Any, Optional
from urllib.parse import unquote

import httpx

from app.core.config import ENV_FILE
from app.ai_modules.next_greenways.bikes import dist_km, minutes_to_text, short_province
from app.ai_modules.next_greenways.db import GreenwaysCache, get_next_greenways_session

DURUNUBI = "https://apis.data.go.kr/B551011/Durunubi"
TOUR = "https://apis.data.go.kr/B551011/KorService2"
GALLERY = "https://apis.data.go.kr/B551011/PhotoGalleryService1"
WEATHER = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
# API 마다 쓰는 키 이름
KEY_NAMES = {
    "durunubi": "GREENWAYS_DURUNUBI_KEY",
    "tour": "GREENWAYS_TOUR_KEY",
    "photo": "GREENWAYS_PHOTO_KEY",
    "weather": "GREENWAYS_WEATHER_KEY",
}
# 키가 비어 있을 때 대신 쓸 키 (예전 GreenWays 와 같아요)
KEY_FALLBACK = {"photo": "tour", "weather": "tour"}
# 예전 이름 (키 하나로 모두 쓰던 때). 위 키가 모두 비어 있으면 이걸 써요.
COMMON_KEY_NAME = "GREENWAYS_DATA_KEY"
ALL_KEY_NAMES = (*KEY_NAMES.values(), COMMON_KEY_NAME)
# 주소 → 어떤 키를 쓸지
BASE_KIND = {DURUNUBI: "durunubi", TOUR: "tour", GALLERY: "photo", WEATHER: "weather"}
TIMEOUT = httpx.Timeout(12.0, connect=6.0)


class ApiError(Exception):
    """공공데이터 API 오류 (사용 횟수 초과, 승인 전 등)"""


# ---------------------------------------------------------
# 인증키
# ---------------------------------------------------------
def _read_env_file() -> dict[str, str]:
    values: dict[str, str] = {}
    try:
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            line = line.strip()
            if not line or line.startswith("#") or "=" not in line:
                continue
            k, v = line.split("=", 1)
            values[k.strip()] = v.strip().strip('"').strip("'")
    except OSError:
        pass
    return values


def _clean_key(raw: Any) -> str:
    raw = str(raw or "").strip()
    if "%" in raw:
        try:
            raw = unquote(raw)
        except Exception:
            pass
    return raw


def _env_value(name: str, file_values: dict[str, str]) -> str:
    """환경변수에 이름이 있으면(빈 값이어도) 그것을, 없으면 backend/.env 값을 써요 → 테스트에서 키를 끌 수 있어요."""
    raw = os.environ[name] if name in os.environ else file_values.get(name, "")
    return _clean_key(raw)


def data_key(kind: str = "durunubi") -> str:
    """kind(durunubi / tour / photo / weather)에 맞는 키. 없으면 대신 쓸 키 → GREENWAYS_DATA_KEY 순서로 찾아요."""
    file_values = _read_env_file()
    names = [KEY_NAMES[kind]]
    if kind in KEY_FALLBACK:
        names.append(KEY_NAMES[KEY_FALLBACK[kind]])
    names.append(COMMON_KEY_NAME)
    for name in names:
        value = _env_value(name, file_values)
        if value:
            return value
    return ""


def has_key(kind: str = "durunubi") -> bool:
    return bool(data_key(kind))


def has_photo_key() -> bool:
    """사진은 국문 관광정보 → 관광사진 순서로 찾아요. 둘 중 하나라도 있으면 돼요."""
    return has_key("tour") or has_key("photo")


def hide_key(text: str) -> str:
    """오류 글에서 모든 키 글자를 *** 로 가려요."""
    from urllib.parse import quote

    out = str(text)
    file_values = _read_env_file()
    for name in ALL_KEY_NAMES:
        key = _env_value(name, file_values)
        if key:
            out = out.replace(key, "***")
            out = out.replace(quote(key, safe=""), "***")
    return out


# ---------------------------------------------------------
# 공통 부르기
# ---------------------------------------------------------
async def call_api(base: str, operation: str, params: dict[str, Any], ok_code: str = "0000") -> dict[str, Any]:
    kind = BASE_KIND.get(base, "durunubi")
    key = data_key(kind)
    if not key:
        raise ApiError(f"공공데이터 키({KEY_NAMES[kind]})가 없어요.")
    query = {"serviceKey": key, **{k: v for k, v in params.items() if v is not None}}
    if base == WEATHER:
        query["dataType"] = "JSON"
    else:
        query.update({"MobileOS": "ETC", "MobileApp": "GreenWays", "_type": "json"})

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            res = await client.get(f"{base}/{operation}", params=query)
    except httpx.HTTPError:
        raise ApiError("공공데이터포털에 연결하지 못했어요.")

    text = res.text
    try:
        data = json.loads(text)
    except ValueError:
        raise ApiError("API 가 JSON 이 아닌 답을 보냈어요: " + hide_key(text)[:200])

    header = (data.get("response") or {}).get("header") or {}
    if header and header.get("resultCode") != ok_code:
        raise ApiError(f"API 오류 ({header.get('resultCode')}): {header.get('resultMsg')}")
    body = (data.get("response") or {}).get("body")
    if not body:
        # 사용 횟수 초과 안내처럼 모양이 다른 답도 오류로 봐요
        raise ApiError("API 오류: " + hide_key(text)[:200])
    return body


def to_list(body: dict[str, Any]) -> list[dict[str, Any]]:
    items = ((body or {}).get("items") or {})
    if not isinstance(items, dict):
        return []
    item = items.get("item") or []
    return item if isinstance(item, list) else [item]


# ---------------------------------------------------------
# 캐시 (서비스 전용 DB 의 greenways_cache 표)
# ---------------------------------------------------------
_MISSING = object()


def cache_get(key: str) -> Any:
    db = get_next_greenways_session()
    try:
        row = db.get(GreenwaysCache, key)
        return _MISSING if row is None else json.loads(row.value)
    finally:
        db.close()


def cache_set(key: str, value: Any) -> None:
    db = get_next_greenways_session()
    try:
        row = db.get(GreenwaysCache, key)
        text = json.dumps(value, ensure_ascii=False)
        if row is None:
            db.add(GreenwaysCache(key=key, value=text))
        else:
            row.value = text
        db.commit()
    finally:
        db.close()


# ---------------------------------------------------------
# 둘레길 (두루누비)
# ---------------------------------------------------------
LEVELS = {"1": "쉬움", "2": "보통", "3": "어려움"}


def clean_text(html: Any) -> str:
    s = str(html or "")
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"</p>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    for a, b in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&#39;", "'"), ("&apos;", "'"), ("&quot;", '"')):
        s = s.replace(a, b)
    s = re.sub(r"[ \t]+", " ", s)
    s = re.sub(r"\n\s*\n+", "\n", s)
    return s.strip()


def to_lines(html: Any) -> list[str]:
    return [x for x in (re.sub(r"^[-·•\s]+", "", line).strip() for line in clean_text(html).split("\n")) if x]


def guess_themes(c: dict[str, Any], route_name: str) -> list[str]:
    text = f"{c.get('crsKorNm', '')} {clean_text(c.get('crsContents'))} {clean_text(c.get('crsSummary'))}"
    t: list[str] = []
    if re.search(r"해파랑|남파랑|서해랑", route_name) or re.search(r"바다|해안|해변|항구|포구|등대|섬", text):
        t.append("sea")
    if re.search(r"숲|솔밭|소나무|편백|수목원|휴양림", text):
        t.append("forest")
    if re.search(r"강변|하천|천변|강을|강줄기|호수|저수지", text):
        t.append("river")
    if re.search(r"능선|고개|봉우리|산길|전망대|정상", text) or "DMZ" in route_name:
        t.append("ridge")
    try:
        if int(c.get("crsLevel") or 0) == 1 and float(c.get("crsDstnc") or 99) <= 15:
            t.append("family")
    except ValueError:
        pass
    return t or ["forest"]


_courses: dict[str, Any] = {"time": 0.0, "list": []}
SIX_HOURS = 6 * 3600


async def get_courses() -> list[dict[str, Any]]:
    """진짜 둘레길 목록 (6시간 동안 기억해요). 키가 없거나 오류면 ApiError."""
    if _courses["list"] and time.time() - _courses["time"] < SIX_HOURS:
        return _courses["list"]

    route_body = await call_api(DURUNUBI, "routeList", {"numOfRows": 50, "pageNo": 1})
    route_names = {r.get("routeIdx"): r.get("themeNm") for r in to_list(route_body)}
    course_body = await call_api(DURUNUBI, "courseList", {"numOfRows": 500, "pageNo": 1})

    out = []
    for c in to_list(course_body):
        route_name = route_names.get(c.get("routeIdx")) or "코리아둘레길"
        sigun = str(c.get("sigun") or "").strip()
        try:
            km = float(c.get("crsDstnc") or 0)
        except ValueError:
            km = 0.0
        try:
            minutes = int(c.get("crsTotlRqrmHour") or 0)
        except ValueError:
            minutes = 0
        out.append({
            "id": str(c.get("crsIdx")),
            "type": "bike" if c.get("brdDiv") == "DNBW" else "walk",
            "route": route_name,
            "name": c.get("crsKorNm") or "",
            "region": (sigun.split(" ")[0] if sigun else "") or "전국",
            "sigun": sigun,
            "km": km,
            "time": minutes_to_text(minutes),
            "level": LEVELS.get(str(c.get("crsLevel")), "보통"),
            "cycle": c.get("crsCycle") or "",
            "themes": guess_themes(c, route_name),
            "desc": (to_lines(c.get("crsSummary")) or [clean_text(c.get("crsContents"))[:60]])[0],
            "summary": to_lines(c.get("crsSummary")),
            "contents": clean_text(c.get("crsContents")),
            "tour_info": to_lines(c.get("crsTourInfo")),
            "traveler": to_lines(c.get("travelerinfo")),
            "gpx": str(c.get("gpxpath") or ""),
            "approx": False,
        })

    def sort_key(x: dict[str, Any]):
        nums = [int(n) for n in re.findall(r"\d+", x["name"])] or [0]
        return (x["route"], re.sub(r"\d+", "", x["name"]), nums)

    out.sort(key=sort_key)
    _courses.update(time=time.time(), list=out)
    return out


# ---------------------------------------------------------
# 둘레길 모양 (GPX)
# ---------------------------------------------------------
def _thin(items: list, max_n: int) -> list:
    if len(items) <= max_n:
        return items
    step = (len(items) - 1) / (max_n - 1)
    return [items[round(i * step)] for i in range(max_n)]


def parse_gpx(text: str) -> list[list[Optional[float]]]:
    pts = []
    for m in re.finditer(r"<(?:trkpt|rtept|wpt)\b([^>]*?)(?:/>|>([\s\S]*?)</(?:trkpt|rtept|wpt)>)", text):
        attrs = m.group(1)
        la = re.search(r"lat\s*=\s*[\"']([-\d.]+)[\"']", attrs)
        lo = re.search(r"lon\s*=\s*[\"']([-\d.]+)[\"']", attrs)
        if not la or not lo:
            continue
        lat, lon = float(la.group(1)), float(lo.group(1))
        if not lat and not lon:
            continue
        ele_m = re.search(r"<ele>\s*([-\d.]+)\s*</ele>", m.group(2) or "")
        pts.append([lat, lon, round(float(ele_m.group(1))) if ele_m else None])
    return pts


async def fetch_shape(course: dict[str, Any]) -> dict[str, Any]:
    url = course.get("gpx") or ""
    if not url:
        return {"ok": False, "reason": "GPX 주소가 없어요"}
    try:
        async with httpx.AsyncClient(timeout=TIMEOUT, follow_redirects=True) as client:
            res = await client.get(re.sub(r"^http:", "https:", url))
    except httpx.HTTPError:
        return {"ok": False, "reason": "GPX 파일을 받지 못했어요", "temporary": True}

    if res.headers.get("content-type", "").startswith("image/"):
        return {"ok": False, "image": url, "reason": "GPX 대신 지도 그림이 왔어요"}

    pts = parse_gpx(res.text)
    if len(pts) < 2:
        return {"ok": False, "reason": "GPX 안에 위치 점이 없어요"}

    km = sum(dist_km(pts[i - 1], pts[i]) for i in range(1, len(pts)))
    eles = [p[2] for p in pts if p[2] is not None]
    detail = _thin(pts, 600)
    return {
        "ok": True,
        "start": pts[0][:2],
        "end": pts[-1][:2],
        "km": round(km * 10) / 10,
        "line": [[round(p[0], 5), round(p[1], 5)] for p in detail],
        "mini": [[round(p[0], 4), round(p[1], 4)] for p in _thin(pts, 40)],
        "ele": _thin([p[2] or 0 for p in detail], 120) if len(eles) > 5 else None,
        "ele_min": min(eles) if eles else None,
        "ele_max": max(eles) if eles else None,
    }


_shape_working: dict[str, asyncio.Task] = {}
_shape_failed: set[str] = set()


async def get_shape(course: dict[str, Any]) -> dict[str, Any]:
    key = f"shape:{course['id']}"
    cached = cache_get(key)
    if cached is not _MISSING:
        return cached
    task = _shape_working.get(course["id"])
    if task is None:
        task = asyncio.ensure_future(fetch_shape(course))
        _shape_working[course["id"]] = task
    try:
        shape = await task
    finally:
        _shape_working.pop(course["id"], None)
    if shape.get("ok"):
        cache_set(key, shape)
    else:
        _shape_failed.add(course["id"])
    return shape


_warming = {"on": False}


async def warm_shapes(courses: list[dict[str, Any]]) -> None:
    """지도 탭용: 아직 모양을 모르는 둘레길을 뒤에서 조금씩(3개씩) 받아요."""
    if _warming["on"]:
        return
    _warming["on"] = True
    try:
        todo = [c for c in courses if c.get("gpx") and c["id"] not in _shape_failed and cache_get(f"shape:{c['id']}") is _MISSING]
        queue = list(todo)

        async def worker():
            while queue:
                c = queue.pop(0)
                try:
                    await get_shape(c)
                except Exception:
                    pass

        await asyncio.gather(worker(), worker(), worker())
    finally:
        _warming["on"] = False


def cached_minis(courses: list[dict[str, Any]]) -> dict[str, Any]:
    out = {}
    for c in courses:
        s = cache_get(f"shape:{c['id']}")
        if s is not _MISSING and s and s.get("ok"):
            out[c["id"]] = {"start": s["start"], "mini": s["mini"]}
    return out


# ---------------------------------------------------------
# 사진
# ---------------------------------------------------------
AREA_CODE = {
    "서울": 1, "인천": 2, "대전": 3, "대구": 4, "광주": 5, "부산": 6, "울산": 7, "세종": 8,
    "경기": 31, "강원": 32, "충북": 33, "충남": 34, "경북": 35, "경남": 36, "전북": 37, "전남": 38, "제주": 39,
}
LDONG_CODE = {
    "서울": 11, "부산": 26, "대구": 27, "인천": 28, "광주": 29, "대전": 30, "울산": 31, "세종": 36,
    "경기": 41, "강원": 51, "충북": 43, "충남": 44, "전북": 52, "전남": 46, "경북": 47, "경남": 48, "제주": 50,
}


def _https(url: str) -> str:
    return re.sub(r"^http:", "https:", str(url or ""))


def to_photo(hit: dict[str, Any], near: bool = False) -> dict[str, Any]:
    return {
        "url": _https(hit["firstimage"]),
        "thumb": _https(hit.get("firstimage2") or hit["firstimage"]),
        "title": hit.get("title", ""),
        "near": near,
    }


def to_gallery_photo(g: dict[str, Any], near: bool = False) -> dict[str, Any]:
    url = _https(g["galWebImageUrl"])
    who = f" · 촬영 {g['galPhotographer']}" if g.get("galPhotographer") else ""
    return {"url": url, "thumb": url, "title": f"{g.get('galTitle', '')}{who}", "near": near}


def photo_keywords(course: dict[str, Any]) -> list[str]:
    words: list[str] = []
    text = " ".join(course.get("tour_info") or []) + " " + " ".join(course.get("summary") or [])
    for m in re.finditer(r"['‘’\"“”]([^'‘’\"“”]{2,15})['‘’\"“”]", text):
        words.append(m.group(1).strip())
    for line in course.get("traveler") or []:
        m = re.match(r"^(시점|종점)\s*:\s*([^(（\n]+)", line)
        if m:
            words.append(m.group(2).strip())
    if course.get("type") == "bike":
        short = re.sub(r"(국토종주|종주)?\s*자전거\s*길|자전거도로", "", course.get("name", "")).strip()
        if short:
            words.append(short)
    seen, out = set(), []
    for w in words:
        if len(w) >= 2 and w not in seen:
            seen.add(w)
            out.append(w)
    return out[:3]


def course_area(course: dict[str, Any]) -> Optional[dict[str, str]]:
    start = str(course.get("sigun") or course.get("region") or "").split("→")[0].strip()
    parts = start.split()
    if not parts:
        return None
    sido = short_province(parts[0])
    town = parts[-1] if len(parts) > 1 else ""
    short = re.sub(r"(특별자치시|특별자치도|광역시|특별시|시|군|구)$", "", town)
    keyword = parts[0] if (not town or town.endswith("구") or len(short) < 2) else short
    return {"sido": sido, "town": town, "keyword": keyword}


def _pick_for(pool: list, item_id: str):
    h = 0
    units = str(item_id).encode("utf-16-le")
    for i in range(0, len(units), 2):
        h = (h * 31 + int.from_bytes(units[i:i + 2], "little")) & 0xFFFFFFFF
    return pool[h % len(pool)]


_region_pools: dict[str, list] = {}
_pause = {"tour": 0.0, "gallery": 0.0}


async def _search_tour(**params) -> Optional[list[dict[str, Any]]]:
    """국문 관광정보 키워드 검색. 오류면 None (5분 쉬어요)."""
    if time.time() < _pause["tour"]:
        return None
    try:
        body = await call_api(TOUR, "searchKeyword2", {"numOfRows": 20, "pageNo": 1, "arrange": "Q", **params})
        return [t for t in to_list(body) if t.get("firstimage")]
    except ApiError:
        _pause["tour"] = time.time() + 300
        return None


async def _search_gallery(keyword: str) -> Optional[list[dict[str, Any]]]:
    """관광사진 검색. 오류면 None (30분 쉬어요)."""
    if time.time() < _pause["gallery"]:
        return None
    try:
        body = await call_api(GALLERY, "gallerySearchList1", {"keyword": keyword, "numOfRows": 30, "pageNo": 1, "arrange": "B"})
        return [g for g in to_list(body) if g.get("galWebImageUrl")]
    except ApiError:
        _pause["gallery"] = time.time() + 1800
        return None


def _in_sido(addr: Any, sido: str) -> bool:
    return not sido or short_province(str(addr or "").split(" ")[0]) == sido


async def find_photo(course: dict[str, Any]) -> tuple[Optional[dict[str, Any]], bool]:
    """(사진, 오류로 못 찾았는지). 장소 이름 → 관광사진 → 시·군 사진 → 시·도 사진 순서로 찾아요."""
    failed = False
    area = course_area(course)
    sido = area["sido"] if area and "→" not in str(course.get("sigun") or "") else ""

    # ① 관광정보에서 장소 이름으로
    for kw in photo_keywords(course):
        hits = await _search_tour(keyword=kw)
        if hits is None:
            return None, True
        hit = next((t for t in hits if _in_sido(t.get("addr1"), sido)), None)
        if hit:
            return to_photo(hit), False

    # ② 관광사진에서 장소 이름으로
    for kw in photo_keywords(course):
        gals = await _search_gallery(kw)
        if gals is None:
            failed = True
            break
        # 어디서 찍었는지 모르는 사진은 쓰지 않아요 (여러 지역을 지나는 길은 예외)
        g = next((x for x in gals if not sido or
                  (x.get("galPhotographyLocation") and _in_sido(x.get("galPhotographyLocation"), sido))), None)
        if g:
            return to_gallery_photo(g), False

    if not area:
        return None, failed

    # ③ 그 시·군 관광지 사진
    town_key = f"town|{area['sido']}|{area['keyword']}|{area['town']}"
    if town_key not in _region_pools:
        hits = await _search_tour(keyword=area["keyword"], contentTypeId=12, numOfRows=50)
        if hits is None:
            return None, True
        in_sido = [t for t in hits if _in_sido(t.get("addr1"), area["sido"])]
        in_town = [t for t in in_sido if area["town"] and area["town"] in str(t.get("addr1") or "")]
        _region_pools[town_key] = in_town or in_sido
    if _region_pools[town_key]:
        return to_photo(_pick_for(_region_pools[town_key], course["id"]), near=True), failed

    gal_key = f"galtown|{area['sido']}|{area['keyword']}"
    if gal_key not in _region_pools:
        gals = await _search_gallery(area["keyword"])
        if gals is None:
            failed = True
        else:
            _region_pools[gal_key] = [g for g in gals if _in_sido(g.get("galPhotographyLocation"), area["sido"]) and g.get("galPhotographyLocation")]
    if _region_pools.get(gal_key):
        return to_gallery_photo(_pick_for(_region_pools[gal_key], course["id"]), near=True), failed

    # ④ 그 시·도 관광지 사진 (지역 코드 → 법정동 코드)
    sido_key = f"sido|{area['sido']}"
    if sido_key not in _region_pools:
        pool: list = []
        error = False
        tries = []
        if area["sido"] in AREA_CODE:
            tries.append({"areaCode": AREA_CODE[area["sido"]]})
        if area["sido"] in LDONG_CODE:
            tries.append({"lDongRegnCd": LDONG_CODE[area["sido"]]})
        for where in tries:
            try:
                body = await call_api(TOUR, "areaBasedList2", {**where, "contentTypeId": 12, "numOfRows": 50, "pageNo": 1, "arrange": "Q"})
                pool = [t for t in to_list(body) if t.get("firstimage")]
                if pool:
                    break
            except ApiError:
                error = True
        if pool or not error:
            _region_pools[sido_key] = pool
        else:
            failed = True
    if _region_pools.get(sido_key):
        return to_photo(_pick_for(_region_pools[sido_key], course["id"]), near=True), failed

    return None, failed


async def route_photo(course: dict[str, Any]) -> dict[str, Any]:
    """길 사진. 결과: {photo, retry}. 한 번 찾은 사진은 DB 에 기억해요."""
    key = f"photo:{course['id']}"
    cached = cache_get(key)
    if cached is not _MISSING:
        return {"photo": cached, "retry": False}
    if not has_photo_key():
        return {"photo": None, "retry": False}
    photo, temporary = await find_photo(course)
    if photo or not temporary:
        cache_set(key, photo)
    return {"photo": photo, "retry": bool(not photo and temporary)}


async def place_photo(keyword: str, sido: str) -> dict[str, Any]:
    """장소 이름으로 사진 하나 (종주 탭의 고정 사진)."""
    keyword = keyword.strip()[:40]
    key = f"place:{keyword}|{sido}"
    cached = cache_get(key)
    if cached is not _MISSING:
        return {"photo": cached, "retry": False}
    if not has_photo_key() or not keyword:
        return {"photo": None, "retry": False}

    photo, temporary = None, False
    hits = await _search_tour(keyword=keyword)
    if hits is None:
        temporary = True
    else:
        hit = next((t for t in hits if _in_sido(t.get("addr1"), sido)), None)
        if hit:
            photo = to_photo(hit)
    if not photo:
        gals = await _search_gallery(keyword)
        if gals is None:
            temporary = True
        else:
            g = next((x for x in gals if _in_sido(x.get("galPhotographyLocation"), sido)), None)
            if g:
                photo = to_gallery_photo(g)
    if photo or not temporary:
        cache_set(key, photo)
    return {"photo": photo, "retry": bool(not photo and temporary)}


# ---------------------------------------------------------
# 날씨 (기상청 단기예보)
# ---------------------------------------------------------
def to_grid(lat: float, lng: float) -> tuple[int, int]:
    """위도·경도 → 기상청 5km 칸 번호 (기상청이 알려준 계산 방법)"""
    RE, GRID, SLAT1, SLAT2, OLON, OLAT, XO, YO = 6371.00877, 5.0, 30.0, 60.0, 126.0, 38.0, 43, 136
    DEG = math.pi / 180
    re_ = RE / GRID
    slat1, slat2, olon, olat = SLAT1 * DEG, SLAT2 * DEG, OLON * DEG, OLAT * DEG
    sn = math.tan(math.pi * 0.25 + slat2 * 0.5) / math.tan(math.pi * 0.25 + slat1 * 0.5)
    sn = math.log(math.cos(slat1) / math.cos(slat2)) / math.log(sn)
    sf = math.tan(math.pi * 0.25 + slat1 * 0.5)
    sf = (sf ** sn) * math.cos(slat1) / sn
    ro = math.tan(math.pi * 0.25 + olat * 0.5)
    ro = re_ * sf / (ro ** sn)
    ra = math.tan(math.pi * 0.25 + lat * DEG * 0.5)
    ra = re_ * sf / (ra ** sn)
    theta = lng * DEG - olon
    if theta > math.pi:
        theta -= 2 * math.pi
    if theta < -math.pi:
        theta += 2 * math.pi
    theta *= sn
    return math.floor(ra * math.sin(theta) + XO + 0.5), math.floor(ro - ra * math.cos(theta) + YO + 0.5)


KST = timezone(timedelta(hours=9))


def kst_date(offset_days: int = 0) -> str:
    return (datetime.now(KST) + timedelta(days=offset_days)).strftime("%Y%m%d")


def weather_base() -> tuple[str, str]:
    """매일 새벽 2시 발표 (오늘 최저·최고 기온이 다 들어 있어요). 2시 15분 전이면 어제 밤 11시 발표."""
    now = datetime.now(KST)
    if now.hour > 2 or (now.hour == 2 and now.minute >= 15):
        return kst_date(0), "0200"
    return kst_date(-1), "2300"


SKY_TEXT = {1: "맑음", 3: "구름많음", 4: "흐림"}
PTY_TEXT = {1: "비", 2: "비/눈", 3: "눈", 4: "소나기"}


def summarize_day(items: list[dict[str, Any]], date: str) -> Optional[dict[str, Any]]:
    day = [i for i in items if i.get("fcstDate") == date]
    if not day:
        return None

    def nums(cat: str) -> list[float]:
        out = []
        for i in day:
            if i.get("category") == cat:
                try:
                    out.append(float(i.get("fcstValue")))
                except (TypeError, ValueError):
                    pass
        return out

    tmp = nums("TMP")
    tmn, tmx = nums("TMN"), nums("TMX")
    pops = nums("POP")
    pty_list = [int(float(i["fcstValue"])) for i in day
                if i.get("category") == "PTY" and "0600" <= str(i.get("fcstTime")) <= "2100"
                and str(i.get("fcstValue")).replace(".", "", 1).isdigit() and float(i["fcstValue"]) > 0]
    pty = pty_list[0] if pty_list else 0
    noon = next((i for i in day if i.get("category") == "SKY" and i.get("fcstTime") == "1200"), None) or \
        next((i for i in day if i.get("category") == "SKY"), None)
    try:
        sky = int(float(noon["fcstValue"])) if noon else 1
    except (TypeError, ValueError):
        sky = 1
    if not tmp and not tmn and not tmx:
        return None
    return {
        "date": date,
        "tmin": round(tmn[0] if tmn else min(tmp)),
        "tmax": round(tmx[0] if tmx else max(tmp)),
        "pop": int(max(pops)) if pops else 0,
        "sky": sky,
        "pty": pty,
        "text": PTY_TEXT.get(pty, "비") if pty else SKY_TEXT.get(sky, "맑음"),
    }


_weather_cache: dict[str, dict[str, Any]] = {}


async def get_weather(lat: float, lng: float) -> dict[str, Any]:
    if not (32 < lat < 39.5 and 124 < lng < 132):
        return {"ok": False, "reason": "우리나라 안의 위치가 아니에요."}
    if not has_key("weather"):
        return {"ok": False, "reason": "공공데이터 키(GREENWAYS_WEATHER_KEY)가 없어서 날씨를 볼 수 없어요."}
    nx, ny = to_grid(lat, lng)
    base_date, base_time = weather_base()
    key = f"{nx},{ny},{base_date}{base_time}"
    if key in _weather_cache:
        return _weather_cache[key]
    try:
        body = await call_api(WEATHER, "getVilageFcst", {
            "pageNo": 1, "numOfRows": 1000, "base_date": base_date, "base_time": base_time, "nx": nx, "ny": ny,
        }, ok_code="00")
    except ApiError as exc:
        return {"ok": False, "reason": hide_key(str(exc))}
    items = to_list(body)
    days = [d for d in (summarize_day(items, kst_date(0)), summarize_day(items, kst_date(1))) if d]
    result = {"ok": bool(days), "base": f"{base_date} {base_time}", "days": days}
    if days:
        _weather_cache[key] = result
    return result
