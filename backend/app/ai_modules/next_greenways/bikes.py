"""자전거길 목록 (전국자전거도로표준데이터 CSV 파일).

data/bike_roads.csv 는 공공데이터포털에서 내려받은 파일이에요. (공공누리, 출처: 공공데이터포털)
인터넷에 물어보지 않아서 키가 없어도 항상 진짜 자전거길이 나와요.
"""

import csv
import math
import re
from functools import lru_cache
from pathlib import Path
from typing import Any

BIKE_FILE = Path(__file__).resolve().parent / "data" / "bike_roads.csv"

# 시·도 대략 위치 (주소가 없을 때 어느 지역인지 알려주려고)
PROVINCES = [
    ("서울", 37.56, 126.98), ("인천", 37.46, 126.70), ("경기", 37.40, 127.30), ("강원", 37.75, 128.30),
    ("충북", 36.75, 127.75), ("충남", 36.55, 126.85), ("대전", 36.35, 127.38), ("세종", 36.48, 127.29),
    ("전북", 35.75, 127.10), ("전남", 34.85, 126.90), ("광주", 35.16, 126.85), ("경북", 36.35, 128.75),
    ("대구", 35.87, 128.60), ("경남", 35.30, 128.30), ("부산", 35.18, 129.07), ("울산", 35.54, 129.31),
    ("제주", 33.40, 126.55),
]

_SHORT = [
    ("서울", "서울"), ("부산", "부산"), ("대구", "대구"), ("인천", "인천"), ("광주", "광주"),
    ("대전", "대전"), ("울산", "울산"), ("세종", "세종"), ("경기", "경기"), ("강원", "강원"),
    ("충청북", "충북"), ("충북", "충북"), ("충청남", "충남"), ("충남", "충남"), ("전라북", "전북"), ("전북", "전북"),
    ("전라남", "전남"), ("전남", "전남"), ("경상북", "경북"), ("경북", "경북"), ("경상남", "경남"), ("경남", "경남"),
    ("제주", "제주"),
]


def short_province(name: str) -> str:
    """'서울특별시' → '서울', '전라남도' → '전남'"""
    s = str(name or "").strip()
    for key, short in _SHORT:
        if key in s:
            return short
    return s[:2]


def nearest_province(lat: float, lng: float) -> str:
    return min(PROVINCES, key=lambda p: (p[1] - lat) ** 2 + (p[2] - lng) ** 2)[0]


def dist_km(a: list[float], b: list[float]) -> float:
    r = 6371.0
    to_rad = math.pi / 180
    d_lat = (b[0] - a[0]) * to_rad
    d_lng = (b[1] - a[1]) * to_rad
    h = math.sin(d_lat / 2) ** 2 + math.cos(a[0] * to_rad) * math.cos(b[0] * to_rad) * math.sin(d_lng / 2) ** 2
    return 2 * r * math.asin(math.sqrt(h))


def minutes_to_text(minutes: float) -> str:
    m = int(minutes or 0)
    if not m:
        return "-"
    h, rest = divmod(m, 60)
    if not h:
        return f"{rest}분"
    return f"{h}시간 {rest}분" if rest else f"{h}시간"


def _valid(lat: float, lng: float) -> bool:
    return 33 < lat < 39 and 124 < lng < 132


def _num(text: str) -> float:
    try:
        return float(str(text).strip())
    except (TypeError, ValueError):
        return float("nan")


def _pick(rec: dict[str, str], *names: str) -> str:
    """칸 이름이 조금 달라도 찾아요 ("총길이(km)" / "총길이")"""
    for n in names:
        for key, value in rec.items():
            if key and n in key.replace(" ", "") and str(value or "").strip():
                return str(value).strip()
    return ""


def _bike_themes(text: str, km: float) -> list[str]:
    t: list[str] = []
    if re.search(r"강|천|호수|저수지|댐", text):
        t.append("river")
    if re.search(r"해안|바다|해변|해수욕|항|포구", text):
        t.append("sea")
    if re.search(r"숲|공원|수목원|솔", text):
        t.append("forest")
    if re.search(r"고개|재|령|산", text):
        t.append("ridge")
    if km <= 5:
        t.append("family")
    return t or ["river"]


def _stable_id(key: str) -> str:
    """이름 + 위치로 늘 같은 번호를 만들어요 (예전 GreenWays 앱과 같은 방식)"""
    h = 0
    units = key.encode("utf-16-le")
    for i in range(0, len(units), 2):
        h = (h * 31 + int.from_bytes(units[i:i + 2], "little")) & 0xFFFFFFFF
    digits = "0123456789abcdefghijklmnopqrstuvwxyz"
    out = ""
    while True:
        h, r = divmod(h, 36)
        out = digits[r] + out
        if not h:
            break
    return f"bike_{out}"


@lru_cache(maxsize=1)
def load_bikes() -> tuple[dict[str, Any], ...]:
    """자전거길 목록 (긴 길이 먼저). 한 번 읽으면 서버가 켜져 있는 동안 기억해요."""
    if not BIKE_FILE.exists():
        return tuple()

    with BIKE_FILE.open(encoding="utf-8-sig", newline="") as f:
        records = list(csv.DictReader(f))

    seen: set[str] = set()
    out: list[dict[str, Any]] = []
    for rec in records:
        name = _pick(rec, "노선명", "자전거도로명", "도로명")
        s_lat, s_lng = _num(_pick(rec, "기점위도", "시점위도")), _num(_pick(rec, "기점경도", "시점경도"))
        e_lat, e_lng = _num(_pick(rec, "종점위도")), _num(_pick(rec, "종점경도"))
        if not name or not _valid(s_lat, s_lng):
            continue

        has_end = _valid(e_lat, e_lng)
        start = [round(s_lat, 5), round(s_lng, 5)]
        end = [round(e_lat, 5), round(e_lng, 5)] if has_end else start

        km_text = _num(_pick(rec, "총길이", "연장", "길이"))
        km = km_text if not math.isnan(km_text) else (dist_km(start, end) if has_end else 0)
        km = round(km * 10) / 10
        if km < 1:
            continue  # 너무 짧은 길은 빼요

        sido = short_province(_pick(rec, "시도명", "시도")) or nearest_province(*start)
        sigungu = _pick(rec, "시군구명", "시군구")
        kind = _pick(rec, "자전거도로종류", "도로종류") or "자전거도로"
        via = _pick(rec, "주요경유지", "경유지")
        frm = _pick(rec, "기점도로명주소", "기점지번주소")
        to = _pick(rec, "종점도로명주소", "종점지번주소")
        org = _pick(rec, "관리기관명")
        tel = _pick(rec, "관리기관전화번호")

        def fmt(v: float) -> str:
            return repr(v).rstrip("0").rstrip(".") if "." in repr(v) else repr(v)

        key = f"{name}|{fmt(start[0])},{fmt(start[1])}|{fmt(end[0])},{fmt(end[1])}"
        if key in seen:
            continue
        seen.add(key)

        bike_id = _stable_id(key)
        minutes = max(5, round(km / 15 * 60))  # 자전거 시속 15km
        display = name if re.search(r"자전거|길$|로$", name) else f"{name} 자전거길"

        out.append({
            "id": bike_id,
            "type": "bike",
            "route": "자전거길",
            "name": display,
            "region": sido,
            "sigun": " ".join(x for x in (sido, sigungu) if x),
            "km": km,
            "time": minutes_to_text(minutes),
            "level": "쉬움" if km <= 10 else "보통" if km <= 30 else "어려움",
            "cycle": kind,
            "themes": _bike_themes(f"{name} {via}", km),
            "desc": f"경유: {via}" if via else f"{kind} · {km}km",
            "summary": [s.strip() for s in re.split(r"[-~→,·]", via) if s.strip()] if via else [],
            "contents": "",
            "tour_info": [],
            "traveler": [x for x in (
                frm and f"시점 : {frm}",
                to and f"종점 : {to}",
                org and f"관리 : {org}{f' ({tel})' if tel else ''}",
            ) if x],
            "gpx": "",
            "approx": True,              # 길 모양이 아니라 시작 · 끝 점만 있어요
            "start": start,
            "end": end,
        })

    out.sort(key=lambda b: -b["km"])
    return tuple(out)


def find_bike(bike_id: str) -> dict[str, Any] | None:
    return next((b for b in load_bikes() if b["id"] == bike_id), None)
