import re
from typing import Any
from urllib.parse import quote

import httpx

from app.core.config import ENV_FILE, get_settings

KAKAO_LOCAL_KEYWORD_URL = "https://dapi.kakao.com/v2/local/search/keyword.json"

_PLACE_TRIGGER_KEYWORDS: tuple[str, ...] = (
    "예약", "식당", "맛집", "카페", "커피", "병원", "치과", "내과", "피부과", "안과",
    "이비인후과", "정형외과", "의원", "한의원", "약국", "미용실", "헤어", "네일",
    "호텔", "펜션", "리조트", "헬스장", "피트니스", "마트", "백화점", "정비소",
    "카센터", "세차", "부동산", "이삿짐", "센터", "라운지", "베이커리", "빵집",
    "고기집", "회식", "식사", "브런치", "방문", "검진", "진료", "픽업", "포장",
    "극장", "영화관", "서점", "도서관", "은행", "구청", "주민센터", "지점", "본점",
)


def _clean_place_text(raw_text: str) -> str:
    cleaned = re.sub(r"\s+", " ", raw_text or "").strip()
    cleaned = re.sub(
        r"(?:20\d{2}[-./년]\s*\d{1,2}[-./월]\s*\d{1,2}일?|\d{1,2}\s*월\s*\d{1,2}\s*일|\d{1,2}\s*일(?:에|까지|부터)?)",
        " ",
        cleaned,
    )
    cleaned = re.sub(
        r"(?:오늘|내일|모레|글피|(?:다음\s*주|이번\s*주)?\s*[월화수목금토일]요일)",
        " ",
        cleaned,
    )
    cleaned = re.sub(
        r"(?:(?:오전|오후|저녁|밤|새벽|낮|아침|점심)\s*)?(?:\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?|\d{1,2}:\d{2})(?:에|까지|부터)?",
        " ",
        cleaned,
    )
    cleaned = re.sub(
        r"(?:시작\s*예정|진행\s*중|지연\s*중|미완료\s*종료|예약\s*완료|예약\s*예정|예약\s*확인|예약함|예약|방문\s*예정|방문|예정|진행|완료|회식|저녁\s*식사|점심\s*식사|식사|모임|미팅|약속|검진|진료|필요|해야\s*함|있음)",
        " ",
        cleaned,
    )
    cleaned = re.sub(r"[^0-9A-Za-z가-힣\s&·-]", " ", cleaned)
    tokens = []
    for tok in cleaned.split():
        base = re.sub(r"(에서|에게|까지|부터|으로|로|은|는|이|가|을|를|의|도|에)$", "", tok)
        cand = base if len(base) >= 2 else tok
        if len(cand) >= 2 and not cand.isdigit():
            tokens.append(cand)
    return " ".join(tokens[:4]).strip()[:80]


def extract_place_query(
    memo_text: str,
    todo_title: str = "",
    explicit_place: str = "",
) -> str:
    """Extract a clean store/place search query for Kakao Local Search, or '' if not a place memo."""
    direct = _clean_place_text(explicit_place) if explicit_place else ""
    if direct and len(direct) >= 2:
        return direct

    raw = f"{memo_text or ''} {todo_title or ''}".strip()
    if not raw or not any(kw in raw for kw in _PLACE_TRIGGER_KEYWORDS):
        return ""

    query = _clean_place_text(memo_text or todo_title or "")
    return query if len(query) >= 2 else ""


def _resolve_kakao_rest_api_key() -> str:
    settings = get_settings()
    key = (settings.KAKAO_REST_API_KEY or "").strip()
    if key:
        return key
    try:
        if ENV_FILE.exists():
            for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("#") or "=" not in stripped:
                    continue
                k, v = stripped.split("=", 1)
                if k.strip() == "KAKAO_REST_API_KEY":
                    val = v.strip().strip('"').strip("'")
                    if val:
                        return val
    except Exception:
        pass
    return ""


def is_kakao_local_configured() -> bool:
    return bool(_resolve_kakao_rest_api_key())


async def search_kakao_local_places_with_status(
    query: str, size: int = 5
) -> tuple[list[dict[str, str]], str]:
    """Query Kakao Local Keyword Search API and return (places, error_message)."""
    q = str(query or "").strip()
    if not q:
        return [], ""

    settings = get_settings()
    if settings.OPENAI_MOCK_MODE:
        return [], ""

    api_key = _resolve_kakao_rest_api_key()
    if not api_key:
        return [], "KAKAO_REST_API_KEY가 설정되지 않았습니다."

    try:
        async with httpx.AsyncClient(timeout=6.0) as http:
            resp = await http.get(
                KAKAO_LOCAL_KEYWORD_URL,
                headers={"Authorization": f"KakaoAK {api_key}"},
                params={"query": q, "size": max(1, min(5, int(size)))},
            )
            if resp.status_code >= 400:
                err_msg = ""
                try:
                    err_body = resp.json()
                    err_msg = str(err_body.get("message") or err_body.get("msg") or "")
                except Exception:
                    err_msg = resp.text[:160]
                if resp.status_code in (401, 403):
                    return [], (
                        f"카카오 로컬 API 인증/권한 오류 (HTTP {resp.status_code}: {err_msg}). "
                        "카카오 디벨로퍼스 콘솔에서 REST API 키와 [카카오맵/로컬] 활성화를 확인해 주세요."
                    )
                return [], f"카카오 로컬 API 오류 (HTTP {resp.status_code}: {err_msg})"
            data: dict[str, Any] = resp.json()
    except Exception as exc:
        return [], f"카카오 로컬 API 연결 실패: {exc}"

    docs = data.get("documents") or []
    results: list[dict[str, str]] = []
    for doc in docs:
        if not isinstance(doc, dict):
            continue
        name = str(doc.get("place_name") or "").strip()
        if not name:
            continue
        phone = str(doc.get("phone") or "").strip()
        road_addr = str(doc.get("road_address_name") or "").strip()
        jibun_addr = str(doc.get("address_name") or "").strip()
        address = road_addr or jibun_addr
        category = str(doc.get("category_name") or "").strip()
        raw_link = str(doc.get("place_url") or "").strip()
        map_fallback = f"https://map.kakao.com/?q={quote(f'{name} {address}'.strip())}"
        link = raw_link if raw_link.startswith(("http://", "https://")) else map_fallback
        results.append(
            {
                "name": name[:200],
                "phone": phone[:64],
                "address": address[:300],
                "category": category[:160],
                "link": link[:500],
            }
        )
    return results, ""


_REGION_TOKEN_RE = re.compile(
    r"(?:서울|부산|대구|인천|광주|대전|울산|세종|경기|강원|충북|충남|전북|전남|경북|경남|제주"
    r"|수원|성남|용인|고양|창원|천안|청주|전주|포항|안산|화성|남양주|평택|부천|안양|파주|김포"
    r"|강남|홍대|명동|판교|분당|인계|광교|영통|잠실|여의도|신촌|이태원|서면|해운대"
    r"|[가-힣]{2,}(?:특별시|광역시|시|군|구|동|읍|면|역|로|길|본점))$"
)


def _has_explicit_region(query: str) -> bool:
    for token in (query or "").split():
        if _REGION_TOKEN_RE.search(token):
            return True
    return False


async def search_kakao_local_places_with_region(
    query: str,
    size: int = 5,
    default_region: str = "",
) -> tuple[list[dict[str, str]], str]:
    """Search Kakao Local with Main-screen region prioritized when query omits a region."""
    q = str(query or "").strip()
    region = str(default_region or "").strip()
    if q and region and not _has_explicit_region(q):
        regional_query = f"{region} {q}".strip()
        candidates, err = await search_kakao_local_places_with_status(regional_query, size=size)
        if err:
            return [], err
        if candidates:
            return candidates, ""
    return await search_kakao_local_places_with_status(q, size=size)


async def lookup_best_kakao_place_with_status(
    memo_text: str,
    todo_title: str = "",
    explicit_place: str = "",
    default_region: str = "",
) -> tuple[dict[str, str], str]:
    """Return (best_place_dict, error_message)."""
    query = extract_place_query(memo_text, todo_title=todo_title, explicit_place=explicit_place)
    if not query:
        return {}, ""
    candidates, err = await search_kakao_local_places_with_region(
        query, size=3, default_region=default_region
    )
    if err:
        return {}, err
    if not candidates and len(query.split()) >= 3:
        shorter = " ".join(query.split()[:2])
        candidates, err = await search_kakao_local_places_with_region(
            shorter, size=3, default_region=default_region
        )
        if err:
            return {}, err
    if not candidates:
        return {}, ""
    for cand in candidates:
        if cand.get("phone"):
            return cand, ""
    return candidates[0], ""


async def lookup_best_kakao_place(
    memo_text: str,
    todo_title: str = "",
    explicit_place: str = "",
    default_region: str = "",
) -> dict[str, str]:
    """Return the best matching Kakao Local place dict (or empty dict if none found)."""
    place, _ = await lookup_best_kakao_place_with_status(
        memo_text,
        todo_title=todo_title,
        explicit_place=explicit_place,
        default_region=default_region,
    )
    return place
