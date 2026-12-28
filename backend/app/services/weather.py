import ipaddress
import re
import time
from datetime import datetime, timezone
from typing import Optional
from urllib.parse import quote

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
from app.schemas.weather import TodayWeatherResponse

DEFAULT_HEADERS = {
    "User-Agent": (
        "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
        "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36"
    ),
    "Accept": "application/json",
}

# Pre-mapped coordinates for major Korean cities (default fallback: 수원)
KNOWN_CITY_COORDS: dict[str, tuple[float, float, str, str]] = {
    "수원": (37.2636, 127.0286, "경기도 수원시", "Suwon"),
    "수원시": (37.2636, 127.0286, "경기도 수원시", "Suwon"),
    "suwon": (37.2636, 127.0286, "경기도 수원시", "Suwon"),
    "suwon-si": (37.2636, 127.0286, "경기도 수원시", "Suwon"),
    "서울": (37.5665, 126.9780, "서울특별시", "Seoul"),
    "서울시": (37.5665, 126.9780, "서울특별시", "Seoul"),
    "서울특별시": (37.5665, 126.9780, "서울특별시", "Seoul"),
    "seoul": (37.5665, 126.9780, "서울특별시", "Seoul"),
    "인천": (37.4563, 126.7052, "인천광역시", "Incheon"),
    "인천광역시": (37.4563, 126.7052, "인천광역시", "Incheon"),
    "incheon": (37.4563, 126.7052, "인천광역시", "Incheon"),
    "부산": (35.1796, 129.0756, "부산광역시", "Busan"),
    "부산광역시": (35.1796, 129.0756, "부산광역시", "Busan"),
    "busan": (35.1796, 129.0756, "부산광역시", "Busan"),
    "대구": (35.8714, 128.6014, "대구광역시", "Daegu"),
    "daegu": (35.8714, 128.6014, "대구광역시", "Daegu"),
    "대전": (36.3504, 127.3845, "대전광역시", "Daejeon"),
    "daejeon": (36.3504, 127.3845, "대전광역시", "Daejeon"),
    "광주": (35.1595, 126.8526, "광주광역시", "Gwangju"),
    "gwangju": (35.1595, 126.8526, "광주광역시", "Gwangju"),
    "울산": (35.5384, 129.3114, "울산광역시", "Ulsan"),
    "ulsan": (35.5384, 129.3114, "울산광역시", "Ulsan"),
    "세종": (36.4800, 127.2890, "세종특별자치시", "Sejong"),
    "sejong": (36.4800, 127.2890, "세종특별자치시", "Sejong"),
    "제주": (33.4996, 126.5312, "제주특별자치도 제주시", "Jeju"),
    "제주시": (33.4996, 126.5312, "제주특별자치도 제주시", "Jeju"),
    "jeju": (33.4996, 126.5312, "제주특별자치도 제주시", "Jeju"),
    "성남": (37.4201, 127.1262, "경기도 성남시", "Seongnam"),
    "seongnam": (37.4201, 127.1262, "경기도 성남시", "Seongnam"),
    "seongnam-si": (37.4201, 127.1262, "경기도 성남시", "Seongnam"),
    "용인": (37.2411, 127.1776, "경기도 용인시", "Yongin"),
    "yongin": (37.2411, 127.1776, "경기도 용인시", "Yongin"),
    "고양": (37.6584, 126.8320, "경기도 고양시", "Goyang"),
    "goyang": (37.6584, 126.8320, "경기도 고양시", "Goyang"),
    "화성": (37.1995, 126.8312, "경기도 화성시", "Hwaseong"),
    "hwaseong": (37.1995, 126.8312, "경기도 화성시", "Hwaseong"),
    "청주": (36.6424, 127.4890, "충청북도 청주시", "Cheongju"),
    "cheongju": (36.6424, 127.4890, "충청북도 청주시", "Cheongju"),
    "전주": (35.8242, 127.1480, "전북특별자치도 전주시", "Jeonju"),
    "jeonju": (35.8242, 127.1480, "전북특별자치도 전주시", "Jeonju"),
    "춘천": (37.8813, 127.7298, "강원특별자치도 춘천시", "Chuncheon"),
    "chuncheon": (37.8813, 127.7298, "강원특별자치도 춘천시", "Chuncheon"),
    "강릉": (37.7519, 128.8761, "강원특별자치도 강릉시", "Gangneung"),
    "gangneung": (37.7519, 128.8761, "강원특별자치도 강릉시", "Gangneung"),
    "창원": (35.2280, 128.6811, "경상남도 창원시", "Changwon"),
    "changwon": (35.2280, 128.6811, "경상남도 창원시", "Changwon"),
}

ENGLISH_TO_KOREAN_CITY: dict[str, tuple[str, str]] = {
    "suwon": ("수원", "경기도 수원시"),
    "suwon-si": ("수원", "경기도 수원시"),
    "seoul": ("서울", "서울특별시"),
    "incheon": ("인천", "인천광역시"),
    "busan": ("부산", "부산광역시"),
    "daegu": ("대구", "대구광역시"),
    "daejeon": ("대전", "대전광역시"),
    "gwangju": ("광주", "광주광역시"),
    "ulsan": ("울산", "울산광역시"),
    "sejong": ("세종", "세종특별자치시"),
    "jeju": ("제주", "제주특별자치도 제주시"),
    "jeju city": ("제주", "제주특별자치도 제주시"),
    "seongnam": ("성남", "경기도 성남시"),
    "seongnam-si": ("성남", "경기도 성남시"),
    "yongin": ("용인", "경기도 용인시"),
    "goyang": ("고양", "경기도 고양시"),
    "hwaseong": ("화성", "경기도 화성시"),
    "cheongju": ("청주", "충청북도 청주시"),
    "jeonju": ("전주", "전북특별자치도 전주시"),
    "chuncheon": ("춘천", "강원특별자치도 춘천시"),
    "gangneung": ("강릉", "강원특별자치도 강릉시"),
    "changwon": ("창원", "경상남도 창원시"),
    "anyang": ("안양", "경기도 안양시"),
    "bucheon": ("부천", "경기도 부천시"),
    "ansan": ("안산", "경기도 안산시"),
    "pyeongtaek": ("평택", "경기도 평택시"),
}

_WEATHER_CACHE: dict[str, tuple[float, TodayWeatherResponse]] = {}
_IP_GEO_CACHE: dict[str, tuple[float, Optional[tuple[str, float, float, str]]]] = {}


def clear_weather_cache() -> None:
    _WEATHER_CACHE.clear()
    _IP_GEO_CACHE.clear()
    clear_all_user_cache_dbs()


def extract_client_ip(
    x_forwarded_for: Optional[str] = None,
    x_real_ip: Optional[str] = None,
    remote_host: Optional[str] = None,
) -> Optional[str]:
    """Extract the client's IP address from reverse-proxy headers or remote socket host."""
    if x_forwarded_for:
        first = x_forwarded_for.split(",")[0].strip()
        if first:
            return first
    if x_real_ip and x_real_ip.strip():
        return x_real_ip.strip()
    if remote_host and remote_host.strip():
        return remote_host.strip()
    return None


def _is_public_ip(ip_str: Optional[str]) -> bool:
    if not ip_str:
        return False
    try:
        addr = ipaddress.ip_address(ip_str.strip())
        return not (
            addr.is_private
            or addr.is_loopback
            or addr.is_link_local
            or addr.is_reserved
            or addr.is_multicast
            or addr.is_unspecified
        )
    except ValueError:
        return False


def _normalize_ip_city_display(
    raw_city: str,
    raw_region: str = "",
    raw_country: str = "",
) -> tuple[str, str]:
    cleaned_city = (raw_city or "").strip()
    cleaned_region = (raw_region or "").strip()
    cleaned_country = (raw_country or "").strip()

    low = cleaned_city.lower()
    low_base = re.sub(r"-(si|gun|gu)$", "", low)
    if low in ENGLISH_TO_KOREAN_CITY:
        return ENGLISH_TO_KOREAN_CITY[low]
    if low_base in ENGLISH_TO_KOREAN_CITY:
        return ENGLISH_TO_KOREAN_CITY[low_base]

    if low in KNOWN_CITY_COORDS:
        # e.g., "서울특별시" or "수원시"
        resolved = KNOWN_CITY_COORDS[low][2]
        short = cleaned_city[:-1] if cleaned_city.endswith("시") and len(cleaned_city) >= 3 else cleaned_city
        if short.endswith("특별") or short.endswith("광역"):
            short = short[:2]
        return (short or cleaned_city, resolved)

    # Combine region + city cleanly without duplicating identical names
    if cleaned_region and cleaned_region != cleaned_city and cleaned_region not in cleaned_city:
        resolved = f"{cleaned_region} {cleaned_city}"
    else:
        resolved = cleaned_city

    if cleaned_country and cleaned_country not in (
        "South Korea",
        "Korea",
        "Republic of Korea",
        "대한민국",
        "KR",
    ):
        if cleaned_country not in resolved:
            resolved = f"{cleaned_country} {resolved}"

    return (cleaned_city, resolved)


async def _resolve_location_from_ip(
    client: httpx.AsyncClient,
    client_ip: Optional[str],
    force_refresh: bool = False,
    ttl: int = 600,
) -> Optional[tuple[str, float, float, str]]:
    """Resolve (city, lat, lon, resolved_location) from client IP using free internet IP geo APIs.

    - Public client IP -> queries geolocation directly for that IP.
    - Private/loopback IP (local dev) -> queries outgoing public IP geolocation.
    - Returns None when geolocation is unavailable so caller falls back to default (수원).
    """
    public_ip = client_ip.strip() if _is_public_ip(client_ip) else None
    geo_cache_key = public_ip or "__self__"
    now_mono = time.monotonic()

    if not force_refresh and geo_cache_key in _IP_GEO_CACHE:
        cached_at, cached_loc = _IP_GEO_CACHE[geo_cache_key]
        if (now_mono - cached_at) < ttl:
            return cached_loc

    # 1) Primary: ipwho.is (HTTPS, no key required)
    try:
        url = f"https://ipwho.is/{quote(public_ip)}" if public_ip else "https://ipwho.is/"
        res = await client.get(url)
        res.raise_for_status()
        data = res.json()
        if data.get("success", True) is not False and data.get("city"):
            lat = data.get("latitude")
            lon = data.get("longitude")
            if lat is not None and lon is not None:
                city_name, resolved = _normalize_ip_city_display(
                    str(data.get("city") or ""),
                    str(data.get("region") or ""),
                    str(data.get("country") or ""),
                )
                if city_name:
                    loc = (city_name, float(lat), float(lon), resolved)
                    _IP_GEO_CACHE[geo_cache_key] = (now_mono, loc)
                    return loc
    except Exception:
        pass

    # 2) Secondary: ip-api.com (native Korean city/region names)
    try:
        url = (
            f"http://ip-api.com/json/{quote(public_ip)}"
            if public_ip
            else "http://ip-api.com/json/"
        )
        res = await client.get(
            url,
            params={
                "fields": "status,country,regionName,city,lat,lon",
                "lang": "ko",
            },
        )
        res.raise_for_status()
        data = res.json()
        if data.get("status") == "success" and data.get("city"):
            lat = data.get("lat")
            lon = data.get("lon")
            if lat is not None and lon is not None:
                city_name, resolved = _normalize_ip_city_display(
                    str(data.get("city") or ""),
                    str(data.get("regionName") or ""),
                    str(data.get("country") or ""),
                )
                if city_name:
                    loc = (city_name, float(lat), float(lon), resolved)
                    _IP_GEO_CACHE[geo_cache_key] = (now_mono, loc)
                    return loc
    except Exception:
        pass

    return None


def _wmo_to_korean(code: Optional[int]) -> tuple[str, str]:
    """Map WMO weather code to (Korean condition label, icon_key)."""
    if code is None:
        return "정보 확인 중", "partly_cloudy"
    if code == 0:
        return "맑음", "clear"
    if code in (1, 2):
        return "구름 조금", "partly_cloudy"
    if code == 3:
        return "흐림", "cloudy"
    if code in (45, 48):
        return "안개", "fog"
    if code in (51, 53, 55, 56, 57):
        return "이슬비", "rain"
    if code in (61, 63, 65, 66, 67):
        return "비", "rain"
    if code in (71, 73, 75, 77, 85, 86):
        return "눈", "snow"
    if code in (80, 81, 82):
        return "소나기", "rain"
    if code in (95, 96, 99):
        return "천둥번개", "thunder"
    return "구름 많음", "cloudy"


def _build_weather_advice(
    icon_key: str,
    temp_c: Optional[float],
    precip_prob: Optional[int],
) -> str:
    if icon_key in ("rain", "thunder") or (precip_prob is not None and precip_prob >= 50):
        return "비 소식이 있으니 외출 시 우산을 챙기세요."
    if icon_key == "snow":
        return "눈이 예상되니 미끄럼 주의 및 따뜻한 복장을 준비하세요."
    if temp_c is not None and temp_c <= 3:
        return "기온이 낮아 쌀쌀합니다. 두꺼운 외투를 챙기세요."
    if temp_c is not None and temp_c >= 28:
        return "기온이 높으니 수분 섭취와 자외선 차단에 유의하세요."
    if icon_key == "fog":
        return "안개가 낄 수 있으니 운전 및 이동 시 시야에 유의하세요."
    return "야외 활동하기 무난한 오늘 날씨입니다."


def _build_summary(
    city: str,
    condition: str,
    temp_c: Optional[float],
    min_c: Optional[float],
    max_c: Optional[float],
) -> str:
    if temp_c is None:
        return f"오늘 {city} 날씨는 {condition}입니다."
    if min_c is not None and max_c is not None:
        return (
            f"오늘 {city} 날씨는 {condition}, 현재 {temp_c:.1f}°C "
            f"(최저 {min_c:.1f}°C / 최고 {max_c:.1f}°C)입니다."
        )
    return f"오늘 {city} 날씨는 {condition}, 현재 {temp_c:.1f}°C입니다."


async def _resolve_coordinates(
    client: httpx.AsyncClient,
    city: str,
) -> Optional[tuple[float, float, str, str]]:
    key = city.strip().lower()
    if key in KNOWN_CITY_COORDS:
        return KNOWN_CITY_COORDS[key]

    geo_url = "https://geocoding-api.open-meteo.com/v1/search"
    res = await client.get(
        geo_url,
        params={"name": city, "count": 1, "language": "ko", "format": "json"},
    )
    res.raise_for_status()
    data = res.json()
    results = data.get("results") or []
    if not results:
        return None
    top = results[0]
    lat = float(top["latitude"])
    lon = float(top["longitude"])
    name = str(top.get("name") or city)
    admin1 = str(top.get("admin1") or "").strip()
    country = str(top.get("country") or "").strip()
    resolved = " ".join(p for p in (admin1, name) if p and p != admin1) or name
    if country and country not in ("대한민국", "South Korea", "Korea") and country not in resolved:
        resolved = f"{country} {resolved}"
    return (lat, lon, resolved, name)


async def _fetch_from_open_meteo_coords(
    client: httpx.AsyncClient,
    city: str,
    lat: float,
    lon: float,
    resolved_location: str,
    location_source: str,
) -> TodayWeatherResponse:
    forecast_url = "https://api.open-meteo.com/v1/forecast"
    res = await client.get(
        forecast_url,
        params={
            "latitude": lat,
            "longitude": lon,
            "current": (
                "temperature_2m,relative_humidity_2m,apparent_temperature,"
                "weather_code,wind_speed_10m"
            ),
            "daily": (
                "weather_code,temperature_2m_max,temperature_2m_min,"
                "precipitation_probability_max"
            ),
            "timezone": "Asia/Seoul",
            "forecast_days": 1,
        },
    )
    res.raise_for_status()
    payload = res.json()

    current = payload.get("current") or {}
    daily = payload.get("daily") or {}

    def _first(arr):
        if isinstance(arr, list) and arr:
            return arr[0]
        return None

    temp_c = current.get("temperature_2m")
    feels_like_c = current.get("apparent_temperature")
    humidity = current.get("relative_humidity_2m")
    wind_kmh = current.get("wind_speed_10m")
    wmo_code = current.get("weather_code")
    if wmo_code is None:
        wmo_code = _first(daily.get("weather_code"))

    temp_max_c = _first(daily.get("temperature_2m_max"))
    temp_min_c = _first(daily.get("temperature_2m_min"))
    precip_prob = _first(daily.get("precipitation_probability_max"))

    condition, icon_key = _wmo_to_korean(
        int(wmo_code) if wmo_code is not None else None
    )
    temp_f = float(temp_c) if temp_c is not None else None
    feels_f = float(feels_like_c) if feels_like_c is not None else None
    min_f = float(temp_min_c) if temp_min_c is not None else None
    max_f = float(temp_max_c) if temp_max_c is not None else None
    hum_i = int(round(float(humidity))) if humidity is not None else None
    wind_f = round(float(wind_kmh), 1) if wind_kmh is not None else None
    precip_i = int(round(float(precip_prob))) if precip_prob is not None else None

    return TodayWeatherResponse(
        city=city,
        resolved_location=resolved_location,
        condition=condition,
        icon_key=icon_key,
        temperature_c=round(temp_f, 1) if temp_f is not None else None,
        feels_like_c=round(feels_f, 1) if feels_f is not None else None,
        temp_min_c=round(min_f, 1) if min_f is not None else None,
        temp_max_c=round(max_f, 1) if max_f is not None else None,
        humidity_pct=hum_i,
        wind_speed_kmh=wind_f,
        precipitation_prob_pct=precip_i,
        advice=_build_weather_advice(icon_key, temp_f, precip_i),
        summary=_build_summary(city, condition, temp_f, min_f, max_f),
        source="Open-Meteo",
        location_source=location_source,
        fetched_at=datetime.now(timezone.utc),
    )


async def _fetch_from_wttr(
    client: httpx.AsyncClient,
    city: str,
    resolved_location_override: Optional[str] = None,
    location_source: str = "default_fallback",
) -> Optional[TodayWeatherResponse]:
    key = city.strip().lower()
    known = KNOWN_CITY_COORDS.get(key)
    query_city = known[3] if known else city
    resolved_location = resolved_location_override or (known[2] if known else city)

    url = f"https://wttr.in/{quote(query_city)}"
    res = await client.get(url, params={"format": "j1", "lang": "ko"})
    res.raise_for_status()
    data = res.json()

    cur_list = data.get("current_condition") or []
    if not cur_list:
        return None
    cur = cur_list[0]
    day = (data.get("weather") or [{}])[0]

    def _to_float(val) -> Optional[float]:
        try:
            return float(val)
        except Exception:
            return None

    def _to_int(val) -> Optional[int]:
        try:
            return int(round(float(val)))
        except Exception:
            return None

    temp_f = _to_float(cur.get("temp_C"))
    feels_f = _to_float(cur.get("FeelsLikeC"))
    min_f = _to_float(day.get("mintempC"))
    max_f = _to_float(day.get("maxtempC"))
    hum_i = _to_int(cur.get("humidity"))
    wind_f = _to_float(cur.get("windspeedKmph"))

    lang_ko = cur.get("lang_ko") or []
    desc_en = cur.get("weatherDesc") or []
    condition = (
        (lang_ko[0].get("value") if lang_ko else None)
        or (desc_en[0].get("value") if desc_en else None)
        or "흐림"
    ).strip()

    low = condition.lower()
    if any(k in low for k in ("천둥", "번개", "thunder")):
        icon_key = "thunder"
    elif any(k in low for k in ("눈", "snow")):
        icon_key = "snow"
    elif any(k in low for k in ("비", "소나기", "rain", "drizzle", "shower")):
        icon_key = "rain"
    elif any(k in low for k in ("안개", "fog", "mist")):
        icon_key = "fog"
    elif any(k in low for k in ("맑", "clear", "sunny")):
        icon_key = "clear"
    elif any(k in low for k in ("구름", "partly")):
        icon_key = "partly_cloudy"
    else:
        icon_key = "cloudy"

    return TodayWeatherResponse(
        city=city,
        resolved_location=resolved_location,
        condition=condition,
        icon_key=icon_key,
        temperature_c=round(temp_f, 1) if temp_f is not None else None,
        feels_like_c=round(feels_f, 1) if feels_f is not None else None,
        temp_min_c=round(min_f, 1) if min_f is not None else None,
        temp_max_c=round(max_f, 1) if max_f is not None else None,
        humidity_pct=hum_i,
        wind_speed_kmh=round(wind_f, 1) if wind_f is not None else None,
        precipitation_prob_pct=None,
        advice=_build_weather_advice(icon_key, temp_f, None),
        summary=_build_summary(city, condition, temp_f, min_f, max_f),
        source="wttr.in",
        location_source=location_source,
        fetched_at=datetime.now(timezone.utc),
    )


async def _reverse_geocode_coords(
    client: httpx.AsyncClient,
    lat: float,
    lon: float,
) -> Optional[str]:
    """Convert browser GPS/Wi-Fi coordinates into a readable Korean region name.

    1) Uses Kakao Local coord2regioncode API when KAKAO_REST_API_KEY is configured.
    2) Falls back to OpenStreetMap Nominatim (free, no key required).
    """
    settings = get_settings()
    kakao_key = (settings.KAKAO_REST_API_KEY or "").strip()
    if kakao_key:
        try:
            resp = await client.get(
                "https://dapi.kakao.com/v2/local/geo/coord2regioncode.json",
                params={"x": lon, "y": lat},
                headers={"Authorization": f"KakaoAK {kakao_key}"},
            )
            if resp.status_code == 200:
                docs = (resp.json() or {}).get("documents") or []
                # Prefer 행정동 ("H"), fall back to 법정동 ("B")
                chosen = next((d for d in docs if d.get("region_type") == "H"), None) or (
                    docs[0] if docs else None
                )
                if chosen:
                    r1 = (chosen.get("region_1depth_name") or "").strip()
                    r2 = (chosen.get("region_2depth_name") or "").strip()
                    r3 = (chosen.get("region_3depth_name") or "").strip()
                    parts = [p for p in (r2 or r1, r3) if p]
                    if parts:
                        return " ".join(parts)
        except Exception:
            pass

    try:
        resp = await client.get(
            "https://nominatim.openstreetmap.org/reverse",
            params={
                "format": "jsonv2",
                "lat": lat,
                "lon": lon,
                "accept-language": "ko",
            },
            headers={
                "User-Agent": DEFAULT_HEADERS.get(
                    "User-Agent", "NEXT-App-Portal/1.0"
                )
            },
        )
        if resp.status_code == 200:
            data = resp.json() or {}
            addr = data.get("address") or {}
            city_part = (
                addr.get("city")
                or addr.get("county")
                or addr.get("town")
                or addr.get("state")
                or ""
            ).strip()
            sub_part = (
                addr.get("borough")
                or addr.get("city_district")
                or addr.get("suburb")
                or addr.get("quarter")
                or addr.get("neighbourhood")
                or ""
            ).strip()
            parts = [p for p in (city_part, sub_part) if p]
            if parts:
                return " ".join(dict.fromkeys(parts))
            name = (data.get("name") or "").strip()
            if name:
                return name
    except Exception:
        pass

    return None


async def fetch_today_weather(
    city: Optional[str] = None,
    lat: Optional[float] = None,
    lon: Optional[float] = None,
    client_ip: Optional[str] = None,
    force_refresh: bool = False,
    user_id: Optional[int] = None,
) -> TodayWeatherResponse:
    """Fetch today's weather from the internet with per-user hourly SQLite DB caching.

    - When `user_id` is provided, stores & reuses fetched data in `user_{user_id}.db`
      keyed by KST hour slot (`YYYY-MM-DD HH`). Repeated login/logout within the same hour
      returns the stored local DB result without accessing the internet again.
    - Explicit `lat` & `lon` -> browser geolocation (`location_source="browser"`).
    - Explicit `city` -> uses that city (`location_source="manual"`).
    - No `lat`/`lon`/`city` -> detects location from `client_ip` (`location_source="ip"`).
    - If IP geolocation fails or is unavailable -> automatically falls back to `수원`
      (`location_source="default_fallback"`).
    """
    explicit_city = (city or "").strip()
    has_browser_coords = lat is not None and lon is not None
    if has_browser_coords:
        db_cache_key = f"weather:coords:{round(float(lat), 2):.2f},{round(float(lon), 2):.2f}"
    elif explicit_city:
        db_cache_key = f"weather:city:{explicit_city.lower()}"
    else:
        db_cache_key = "weather:auto"
    if user_id is not None:
        async with get_user_cache_lock(user_id, db_cache_key):
            return await _fetch_today_weather_impl(
                explicit_city=explicit_city,
                browser_lat=float(lat) if has_browser_coords else None,
                browser_lon=float(lon) if has_browser_coords else None,
                db_cache_key=db_cache_key,
                client_ip=client_ip,
                force_refresh=force_refresh,
                user_id=user_id,
            )
    return await _fetch_today_weather_impl(
        explicit_city=explicit_city,
        browser_lat=float(lat) if has_browser_coords else None,
        browser_lon=float(lon) if has_browser_coords else None,
        db_cache_key=db_cache_key,
        client_ip=client_ip,
        force_refresh=force_refresh,
        user_id=None,
    )


async def _fetch_today_weather_impl(
    explicit_city: str,
    browser_lat: Optional[float],
    browser_lon: Optional[float],
    db_cache_key: str,
    client_ip: Optional[str],
    force_refresh: bool,
    user_id: Optional[int],
) -> TodayWeatherResponse:
    settings = get_settings()
    default_city = settings.WEATHER_DEFAULT_CITY.strip() or "수원"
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
                restored = TodayWeatherResponse(**cached_payload)
                restored.cached = True
                restored.hour_slot = stored_slot or hour_slot
                return restored

    ttl = max(0, settings.WEATHER_CACHE_TTL_SECONDS)
    now_mono = time.monotonic()

    target_city = explicit_city or default_city
    resolved_coords: Optional[tuple[float, float, str]] = None
    location_source = "manual" if explicit_city else "default_fallback"

    last_exc: Optional[Exception] = None
    try:
        async with httpx.AsyncClient(
            timeout=6.0,
            follow_redirects=True,
            headers=DEFAULT_HEADERS,
        ) as client:
            if browser_lat is not None and browser_lon is not None:
                rev_name = await _reverse_geocode_coords(client, browser_lat, browser_lon)
                display_name = rev_name or f"{browser_lat:.2f}, {browser_lon:.2f}"
                target_city = display_name
                resolved_coords = (browser_lat, browser_lon, display_name)
                location_source = "browser"
            elif not explicit_city:
                ip_loc = await _resolve_location_from_ip(
                    client,
                    client_ip=client_ip,
                    force_refresh=force_refresh or (user_id is not None),
                    ttl=ttl,
                )
                if ip_loc is not None:
                    target_city, lat, lon, resolved_loc = ip_loc
                    resolved_coords = (lat, lon, resolved_loc)
                    location_source = "ip"
                else:
                    target_city = default_city
                    location_source = "default_fallback"

            if user_id is None:
                mem_cache_key = f"{location_source}:{target_city.lower()}"
                cached = _WEATHER_CACHE.get(mem_cache_key)
                if not force_refresh and cached is not None:
                    cached_at, cached_res = cached
                    if (now_mono - cached_at) < ttl:
                        return cached_res

            try:
                if resolved_coords is not None:
                    lat, lon, resolved_loc = resolved_coords
                else:
                    coords = await _resolve_coordinates(client, target_city)
                    if coords is None:
                        coords = KNOWN_CITY_COORDS.get(default_city.lower())
                        if coords is not None:
                            target_city = default_city
                            location_source = "default_fallback"
                    if coords is not None:
                        lat, lon, resolved_loc, _ = coords
                    else:
                        lat = lon = None
                        resolved_loc = target_city

                if lat is not None and lon is not None:
                    result = await _fetch_from_open_meteo_coords(
                        client=client,
                        city=target_city,
                        lat=lat,
                        lon=lon,
                        resolved_location=resolved_loc,
                        location_source=location_source,
                    )
                    result.cached = False
                    result.hour_slot = hour_slot
                    if user_id is not None:
                        write_user_hourly_cache(
                            user_id=user_id,
                            cache_key=db_cache_key,
                            category="weather",
                            hour_slot=hour_slot,
                            fetched_at=current_kst_now().isoformat(),
                            payload=result.model_dump(mode="json"),
                        )
                    else:
                        _WEATHER_CACHE[f"{location_source}:{target_city.lower()}"] = (
                            now_mono,
                            result,
                        )
                    return result
            except Exception as exc:
                last_exc = exc

            try:
                fallback = await _fetch_from_wttr(
                    client,
                    target_city,
                    resolved_location_override=resolved_coords[2] if resolved_coords else None,
                    location_source=location_source,
                )
                if fallback is not None:
                    fallback.cached = False
                    fallback.hour_slot = hour_slot
                    if user_id is not None:
                        write_user_hourly_cache(
                            user_id=user_id,
                            cache_key=db_cache_key,
                            category="weather",
                            hour_slot=hour_slot,
                            fetched_at=current_kst_now().isoformat(),
                            payload=fallback.model_dump(mode="json"),
                        )
                    else:
                        _WEATHER_CACHE[f"{location_source}:{target_city.lower()}"] = (
                            now_mono,
                            fallback,
                        )
                    return fallback
            except Exception as exc:
                last_exc = exc
    except Exception as exc:
        last_exc = exc

    if user_id is not None and stale_db_payload is not None:
        restored = TodayWeatherResponse(**stale_db_payload)
        restored.cached = True
        restored.hour_slot = stale_db_slot
        return restored

    if user_id is None:
        mem_cache_key = f"{location_source}:{target_city.lower()}"
        cached = _WEATHER_CACHE.get(mem_cache_key)
        if cached is not None:
            return cached[1]

    known = KNOWN_CITY_COORDS.get(target_city.lower())
    err_detail = f" ({type(last_exc).__name__})" if last_exc is not None else ""
    return TodayWeatherResponse(
        city=target_city,
        resolved_location=known[2] if known else target_city,
        condition="조회 실패",
        icon_key="cloudy",
        advice="잠시 후 새로고침을 눌러 다시 확인해 주세요.",
        summary=f"{target_city}의 오늘 날씨 정보를 인터넷에서 불러오지 못했습니다.",
        source="internet",
        location_source=location_source,
        cached=False,
        hour_slot=hour_slot,
        fetched_at=datetime.now(timezone.utc),
        error=f"{target_city}의 실시간 날씨를 불러오지 못했습니다.{err_detail}",
    )
