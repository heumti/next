"""공공데이터포털(data.go.kr) API 부르기.

- 한국관광공사 반려동물 동반여행 서비스(KorPetTourService2), 기상청 단기예보(날씨)
- 인증키는 backend/.env 에서 API 마다 따로 읽어요.
    BUDDYTRIP_PET_KEY (반려동물 동반여행) · BUDDYTRIP_WEATHER_KEY (기상청 단기예보)
  WEATHER 키가 비면 PET 키를 같이 써요.
  둘 다 비면 BUDDYTRIP_DATA_KEY → GREENWAYS_DATA_KEY 순서로 찾아요.
- 키가 없으면 아무것도 부르지 않고 예시 장소를 써요. → 테스트에서도 외부 API 를 부르지 않아요.
- 모두 무료 API 예요. 하루 사용 횟수(1,000번)를 넘으면 그날만 멈추고 요금은 없어요.
- 같은 질문은 서비스 전용 DB(buddytrip_cache)에 기억해 두고 다시 써요.
"""

import asyncio
import json
import math
import os
import re
from datetime import datetime, timedelta, timezone
from typing import Any, Awaitable, Callable
from urllib.parse import quote, unquote

import httpx

from app.core.config import ENV_FILE
from app.ai_modules.next_buddytrip.db import BuddytripCache, get_next_buddytrip_session

PET = "https://apis.data.go.kr/B551011/KorPetTourService2"
WEATHER = "https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0"
# API 마다 키를 찾는 순서 (앞에서부터, 비어 있으면 다음 이름)
KEY_CHAINS = {
    "pet": ("BUDDYTRIP_PET_KEY", "BUDDYTRIP_DATA_KEY", "GREENWAYS_DATA_KEY"),
    "weather": ("BUDDYTRIP_WEATHER_KEY", "BUDDYTRIP_PET_KEY", "BUDDYTRIP_DATA_KEY", "GREENWAYS_DATA_KEY"),
}
KEY_NAMES = ("BUDDYTRIP_PET_KEY", "BUDDYTRIP_WEATHER_KEY", "BUDDYTRIP_DATA_KEY", "GREENWAYS_DATA_KEY")
TIMEOUT = httpx.Timeout(12.0, connect=6.0)
KST = timezone(timedelta(hours=9))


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


def _env_value(name: str, file_values: dict[str, str]) -> str:
    """환경변수에 이름이 있으면(빈 값이어도) 그것을, 없으면 backend/.env 값을 써요 → 테스트에서 키를 끌 수 있어요."""
    raw = os.environ[name] if name in os.environ else file_values.get(name, "")
    raw = (raw or "").strip()
    if "%" in raw:
        try:
            raw = unquote(raw)
        except Exception:
            pass
    return raw


def data_key(kind: str = "pet") -> str:
    """kind(pet / weather)에 맞는 키. KEY_CHAINS 순서대로 찾아요."""
    file_values = _read_env_file()
    for name in KEY_CHAINS[kind]:
        value = _env_value(name, file_values)
        if value:
            return value
    return ""


def has_key(kind: str = "pet") -> bool:
    return bool(data_key(kind))


def hide_key(text: str) -> str:
    """오류 글에서 모든 키 글자를 *** 로 가려요."""
    out = str(text)
    file_values = _read_env_file()
    for name in KEY_NAMES:
        key = _env_value(name, file_values)
        if key:
            out = out.replace(key, "***").replace(quote(key, safe=""), "***")
    return out


def friendly(exc: Exception) -> str:
    """오류를 알아듣기 쉬운 말로 바꿔요."""
    m = hide_key(str(exc))
    if m.startswith("22"):
        return "오늘 사용 횟수(하루 1,000번)를 다 썼어요. 내일 다시 돼요."
    if m.startswith("30") or "NOT_REGISTERED" in m:
        return "키가 아직 등록 안 됐어요. 신청 직후면 1시간쯤 기다려 주세요."
    if m.startswith("20") or "ACCESS_DENIED" in m:
        return "반려동물 동반여행 API 활용신청이 안 되어 있어요."
    return f"정보를 불러오지 못했어요. ({m[:80]})"


def _xml_error(text: str) -> str:
    code = re.search(r"<returnReasonCode>(\d+)</returnReasonCode>", text)
    msg = re.search(r"<returnAuthMsg>([^<]+)</returnAuthMsg>", text)
    if code:
        return f"{code.group(1)} {msg.group(1) if msg else ''}".strip()
    return "응답을 읽을 수 없어요"


# ---------------------------------------------------------
# 공통 부르기
# ---------------------------------------------------------
async def call_api(base: str, operation: str, params: dict[str, Any], ok_code: str = "0000") -> dict[str, Any]:
    kind = "weather" if base == WEATHER else "pet"
    key = data_key(kind)
    if not key:
        raise ApiError(f"공공데이터 키({KEY_CHAINS[kind][0]})가 없어요.")
    query = {"serviceKey": key, **{k: v for k, v in params.items() if v not in (None, "")}}
    if base == WEATHER:
        query["dataType"] = "JSON"
    else:
        query.update({"MobileOS": "ETC", "MobileApp": "BuddyTrip", "_type": "json"})

    try:
        async with httpx.AsyncClient(timeout=TIMEOUT) as client:
            res = await client.get(f"{base}/{operation}", params=query)
    except httpx.HTTPError:
        raise ApiError("공공데이터포털에 연결하지 못했어요.")

    text = res.text
    try:
        data = json.loads(text)
    except ValueError:
        raise ApiError(_xml_error(text))

    header = (data.get("response") or {}).get("header") or {}
    if not header:
        raise ApiError(_xml_error(text))
    if header.get("resultCode") != ok_code:
        raise ApiError(f"{header.get('resultCode')} {header.get('resultMsg')}")
    return (data.get("response") or {}).get("body") or {}


def to_list(body: dict[str, Any]) -> list[dict[str, Any]]:
    # 결과가 없으면 items 가 "" (빈 글자)로 와요 → 빈 목록
    items = (body or {}).get("items") or {}
    if not isinstance(items, dict):
        return []
    item = items.get("item") or []
    return item if isinstance(item, list) else [item]


async def call_pet(operation: str, params: dict[str, Any]) -> tuple[list[dict[str, Any]], int]:
    body = await call_api(PET, operation, params)
    try:
        total = int(body.get("totalCount") or 0)
    except (TypeError, ValueError):
        total = 0
    return to_list(body), total


# ---------------------------------------------------------
# 캐시 (서비스 전용 DB 의 buddytrip_cache 표)
# minutes 분 안에 저장한 게 있으면 그걸 쓰고, 없으면 새로 불러와요.
# 새로 부르다 실패하면 예전에 저장한 거라도 보여줘요.
# ---------------------------------------------------------
def _cache_row(key: str) -> tuple[Any, float] | None:
    db = get_next_buddytrip_session()
    try:
        row = db.get(BuddytripCache, key)
        if row is None:
            return None
        updated = row.updated_at
        if updated.tzinfo is None:
            updated = updated.replace(tzinfo=timezone.utc)
        age = (datetime.now(timezone.utc) - updated).total_seconds()
        return json.loads(row.value), age
    finally:
        db.close()


def _cache_set(key: str, value: Any) -> None:
    db = get_next_buddytrip_session()
    try:
        row = db.get(BuddytripCache, key)
        text = json.dumps(value, ensure_ascii=False)
        if row is None:
            db.add(BuddytripCache(key=key, value=text))
        else:
            row.value = text
            row.updated_at = datetime.now(timezone.utc)
        db.commit()
    finally:
        db.close()


async def cached(key: str, minutes: float, fn: Callable[[], Awaitable[Any]]) -> Any:
    hit = _cache_row(key)
    if hit is not None and hit[1] < minutes * 60:
        return hit[0]
    try:
        value = await fn()
    except ApiError:
        if hit is not None:
            return hit[0]
        raise
    _cache_set(key, value)
    return value


# ---------------------------------------------------------
# 장소 정리
# ---------------------------------------------------------
TYPE = {"12": "관광지", "14": "문화시설", "15": "축제", "28": "레포츠", "32": "숙소", "38": "쇼핑", "39": "식당"}

# 법정동 시·도 코드 → 예전 지역코드(areaCode). 법정동 코드로 안 나오면 한 번 더 찾아봐요.
OLD_AREA = {"11": 1, "28": 2, "30": 3, "27": 4, "29": 5, "26": 6, "31": 7, "36": 8, "41": 31, "51": 32,
            "43": 33, "44": 34, "47": 35, "48": 36, "52": 37, "46": 38, "50": 39}


def _num(v: Any) -> float | None:
    try:
        n = float(v)
    except (TypeError, ValueError):
        return None
    return n or None


def short_area(addr: str) -> str:
    """"강원특별자치도 강릉시 ..." → "강원 강릉시" """
    p = str(addr or "").split(" ")
    s = re.sub(r"특별자치도|특별자치시|특별시|광역시|도$", "", p[0] if p else "")
    return f"{s} {p[1] if len(p) > 1 else ''}".strip()


def simple(it: dict[str, Any]) -> dict[str, Any]:
    addr = it.get("addr1") or ""
    dist = _num(it.get("dist"))
    return {
        "id": str(it.get("contentid") or ""),
        "typeId": str(it.get("contenttypeid") or ""),
        "type": TYPE.get(str(it.get("contenttypeid") or ""), "기타"),
        "title": it.get("title") or "",
        "addr": addr,
        "area": short_area(addr),
        "img": it.get("firstimage") or it.get("firstimage2") or "",
        "lat": _num(it.get("mapy")),
        "lng": _num(it.get("mapx")),
        "dist": round(dist) if dist else None,
    }


def clean_text(html: Any) -> str:
    s = str(html or "")
    s = re.sub(r"<br\s*/?>", "\n", s, flags=re.I)
    s = re.sub(r"<[^>]+>", "", s)
    for a, b in (("&nbsp;", " "), ("&amp;", "&"), ("&lt;", "<"), ("&gt;", ">"), ("&#39;", "'"), ("&quot;", '"')):
        s = s.replace(a, b)
    return s.strip()


# ---------------------------------------------------------
# 반려동물 동반 장소
# ---------------------------------------------------------
async def near(lat: float, lng: float, type_id: str, radius: int) -> list[dict[str, Any]]:
    key = f"near:{lat:.2f},{lng:.2f}:{type_id}:{radius}"

    async def fetch():
        items, _ = await call_pet("locationBasedList2", {
            "mapX": lng, "mapY": lat, "radius": radius, "arrange": "E", "numOfRows": 30, "pageNo": 1,
            "contentTypeId": type_id,
        })
        return [simple(x) for x in items]

    return await cached(key, 30, fetch)


async def search(q: str, type_id: str) -> list[dict[str, Any]]:
    async def fetch():
        items, _ = await call_pet("searchKeyword2", {
            "keyword": q, "arrange": "Q", "numOfRows": 30, "pageNo": 1, "contentTypeId": type_id,
        })
        return [simple(x) for x in items]

    return await cached(f"search:{q}:{type_id}", 60, fetch)


async def recommend(type_id: str) -> list[dict[str, Any]]:
    async def fetch():
        items, _ = await call_pet("areaBasedList2", {"arrange": "Q", "numOfRows": 20, "pageNo": 1, "contentTypeId": type_id})
        return [simple(x) for x in items]

    return await cached(f"list:{type_id}", 360, fetch)


async def region(code: str, type_id: str, page: int) -> dict[str, Any]:
    async def fetch():
        p = {"arrange": "Q", "numOfRows": 40, "pageNo": page, "contentTypeId": type_id}
        items, total = await call_pet("areaBasedList2", {**p, "lDongRegnCd": code})
        if not total and code in OLD_AREA:
            items, total = await call_pet("areaBasedList2", {**p, "areaCode": OLD_AREA[code]})
        return {"items": [simple(x) for x in items], "total": total}

    return await cached(f"region:{code}:{type_id}:{page}", 360, fetch)


async def place(content_id: str) -> dict[str, Any] | None:
    async def fetch():
        common, pet, imgs = await asyncio.gather(
            call_pet("detailCommon2", {"contentId": content_id}),
            call_pet("detailPetTour2", {"contentId": content_id}),
            call_pet("detailImage2", {"contentId": content_id, "imageYN": "Y"}),
            return_exceptions=True,
        )
        if isinstance(common, Exception):
            raise common
        if not common[0]:
            return None
        c = common[0][0]
        p = pet[0][0] if not isinstance(pet, Exception) and pet[0] else {}
        photos = [] if isinstance(imgs, Exception) else [i.get("originimgurl") for i in imgs[0]]
        base = simple(c)
        all_photos: list[str] = []
        for u in [base["img"], *photos]:
            if u and u not in all_photos:
                all_photos.append(u)
        return {
            **base,
            "tel": c.get("tel") or "",
            "overview": clean_text(c.get("overview")),
            "photos": all_photos[:6],
            "pet": {
                "zone": p.get("acmpyTypeCd") or "",        # 동반 구역 (예: 전구역 동반가능)
                "animals": p.get("acmpyPsblCpam") or "",   # 동반 가능 동물
                "need": p.get("acmpyNeedMtr") or "",       # 꼭 챙길 것
                "etc": p.get("etcAcmpyInfo") or "",        # 기타 안내
                "facility": p.get("relaPosesFclty") or "", # 있는 시설
                "risk": p.get("relaAcdntRiskMtr") or "",   # 사고 예방 안내
            },
        }

    return await cached(f"place:{content_id}", 1440, fetch)


# ---------------------------------------------------------
# 날씨 (기상청 단기예보)
# ---------------------------------------------------------
def to_grid(lat: float, lng: float) -> tuple[int, int]:
    """위도·경도 → 기상청 격자 번호"""
    RE, GRID, SLAT1, SLAT2, OLON, OLAT, XO, YO = 6371.00877, 5.0, 30.0, 60.0, 126.0, 38.0, 43, 136
    D = math.pi / 180
    re_ = RE / GRID
    s1, s2, olon, olat = SLAT1 * D, SLAT2 * D, OLON * D, OLAT * D
    sn = math.tan(math.pi * 0.25 + s2 * 0.5) / math.tan(math.pi * 0.25 + s1 * 0.5)
    sn = math.log(math.cos(s1) / math.cos(s2)) / math.log(sn)
    sf = math.tan(math.pi * 0.25 + s1 * 0.5)
    sf = sf ** sn * math.cos(s1) / sn
    ro = math.tan(math.pi * 0.25 + olat * 0.5)
    ro = re_ * sf / ro ** sn
    ra = math.tan(math.pi * 0.25 + lat * D * 0.5)
    ra = re_ * sf / ra ** sn
    th = lng * D - olon
    if th > math.pi:
        th -= 2 * math.pi
    if th < -math.pi:
        th += 2 * math.pi
    th *= sn
    return math.floor(ra * math.sin(th) + XO + 0.5), math.floor(ro - ra * math.cos(th) + YO + 0.5)


def describe(slot: dict[str, str], tmn: float | None, tmx: float | None) -> dict[str, Any]:
    temp = float(slot.get("TMP") or 0)
    pty = int(float(slot.get("PTY") or 0))
    sky = int(float(slot.get("SKY") or 1))
    text, icon = "맑음", "☀️"
    if pty in (1, 4):
        text, icon = "비", "🌧️"
    elif pty == 2:
        text, icon = "비/눈", "🌨️"
    elif pty == 3:
        text, icon = "눈", "❄️"
    elif sky == 3:
        text, icon = "구름 많음", "⛅"
    elif sky == 4:
        text, icon = "흐림", "☁️"

    tip = "산책하기 좋아요!"
    if pty > 0:
        tip = "비나 눈 소식이 있어요. 실내 장소를 추천해요"
    elif temp >= 28:
        tip = "더워요! 뜨거운 바닥에 발바닥 조심해요"
    elif temp <= 0:
        tip = "추워요! 옷을 따뜻하게 입혀 주세요"
    temp_out = int(temp) if temp.is_integer() else temp
    return {"temp": temp_out, "text": text, "icon": icon, "pop": int(float(slot.get("POP") or 0)),
            "min": tmn, "max": tmx, "tip": tip}


async def weather(lat: float, lng: float) -> dict[str, Any]:
    nx, ny = to_grid(lat, lng)
    now = datetime.now(KST)
    # 새벽 2시 발표 자료를 써요 (2시 15분 전이면 어제 밤 11시 자료)
    base_date, base_time = now.strftime("%Y%m%d"), "0200"
    if now.hour < 2 or (now.hour == 2 and now.minute < 15):
        base_date, base_time = (now - timedelta(days=1)).strftime("%Y%m%d"), "2300"
    today = now.strftime("%Y%m%d")

    async def fetch():
        body = await call_api(WEATHER, "getVilageFcst", {
            "pageNo": 1, "numOfRows": 1000, "base_date": base_date, "base_time": base_time, "nx": nx, "ny": ny,
        }, ok_code="00")
        items = to_list(body)
        slots: dict[str, dict[str, str]] = {}
        tmn = tmx = None
        for it in items:
            k = f"{it.get('fcstDate')}{it.get('fcstTime')}"
            slots.setdefault(k, {})[it.get("category")] = it.get("fcstValue")
            if it.get("fcstDate") == today and it.get("category") == "TMN":
                tmn = _num(it.get("fcstValue"))
            if it.get("fcstDate") == today and it.get("category") == "TMX":
                tmx = _num(it.get("fcstValue"))
        if not slots:
            raise ApiError("날씨 자료가 비어 있어요")
        now_key = f"{today}{now.hour:02d}00"
        keys = sorted(slots)
        pick = next((k for k in keys if k >= now_key), keys[-1])
        return describe(slots[pick], tmn, tmx)

    return await cached(f"wx:{nx},{ny}:{base_date}{base_time}:{now.hour}", 60, fetch)
