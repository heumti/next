"""공공데이터 키가 없을 때 보여 주는 예시 장소 8곳.

진짜 정보가 아니라 화면을 미리 볼 수 있게 만든 예시예요. (사진은 없어요)
키를 넣으면 한국관광공사 반려동물 동반여행 정보가 나와요.
"""

import math
from typing import Any

from app.ai_modules.next_buddytrip.public_api import short_area

_PET_OK = {"zone": "전구역 동반가능", "animals": "모든 견종 동반 가능 (맹견 제외)", "need": "목줄 착용, 배변봉투 지참",
           "etc": "", "facility": "음수대, 주차장", "risk": ""}

SAMPLE_PLACES: list[dict[str, Any]] = [
    {"id": "sample-1", "typeId": "12", "type": "관광지", "title": "예시) 한강 반려견 산책길", "region": "11",
     "addr": "서울특별시 영등포구 여의동로 330", "lat": 37.5283, "lng": 126.9326,
     "overview": "강바람을 맞으며 반려견과 걷기 좋은 예시 산책길이에요.", "pet": _PET_OK},
    {"id": "sample-2", "typeId": "39", "type": "식당", "title": "예시) 멍멍 브런치 카페", "region": "11",
     "addr": "서울특별시 마포구 와우산로 100", "lat": 37.5512, "lng": 126.9228,
     "overview": "반려견 전용 메뉴가 있는 예시 카페예요.",
     "pet": {**_PET_OK, "zone": "실내 동반가능", "animals": "소형견, 중형견", "facility": "펫 의자, 물그릇"}},
    {"id": "sample-3", "typeId": "32", "type": "숙소", "title": "예시) 솔숲 펫 글램핑", "region": "51",
     "addr": "강원특별자치도 강릉시 사천면 해안로 50", "lat": 37.8361, "lng": 128.8710,
     "overview": "소나무 숲 옆에서 반려견과 함께 묵는 예시 글램핑장이에요.",
     "pet": {**_PET_OK, "zone": "일부구역 동반가능", "animals": "소형견, 중형견 (15kg 이하)", "need": "목줄, 이동장, 배변패드"}},
    {"id": "sample-4", "typeId": "12", "type": "관광지", "title": "예시) 경포 바닷가 산책로", "region": "51",
     "addr": "강원특별자치도 강릉시 창해로 514", "lat": 37.8050, "lng": 128.9076,
     "overview": "바다를 보며 반려견과 걷는 예시 해변 산책로예요.", "pet": _PET_OK},
    {"id": "sample-5", "typeId": "28", "type": "레포츠", "title": "예시) 숲속 펫 놀이터", "region": "41",
     "addr": "경기도 가평군 가평읍 북한강변로 200", "lat": 37.8315, "lng": 127.5105,
     "overview": "울타리 안에서 반려견이 마음껏 뛰어노는 예시 놀이터예요.",
     "pet": {**_PET_OK, "facility": "놀이터, 샤워장"}},
    {"id": "sample-6", "typeId": "12", "type": "관광지", "title": "예시) 오름 반려견 둘레길", "region": "50",
     "addr": "제주특별자치도 제주시 조천읍 교래리 100", "lat": 33.4310, "lng": 126.6680,
     "overview": "오름을 따라 반려견과 걷는 예시 둘레길이에요.", "pet": _PET_OK},
    {"id": "sample-7", "typeId": "39", "type": "식당", "title": "예시) 바다 앞 펫 식당", "region": "26",
     "addr": "부산광역시 해운대구 해운대해변로 200", "lat": 35.1587, "lng": 129.1604,
     "overview": "바다가 보이는 테라스에서 반려견과 함께 먹는 예시 식당이에요.",
     "pet": {**_PET_OK, "zone": "야외 테라스 동반가능", "animals": "소형견"}},
    {"id": "sample-8", "typeId": "32", "type": "숙소", "title": "예시) 바닷가 펫 펜션", "region": "26",
     "addr": "부산광역시 기장군 기장읍 기장해안로 300", "lat": 35.1950, "lng": 129.2230,
     "overview": "반려견 전용 마당이 있는 예시 펜션이에요.", "pet": _PET_OK},
]


def _dist_m(lat1: float, lng1: float, lat2: float, lng2: float) -> float:
    d = math.pi / 180
    x = math.sin((lat2 - lat1) * d / 2) ** 2 + math.cos(lat1 * d) * math.cos(lat2 * d) * math.sin((lng2 - lng1) * d / 2) ** 2
    return 2 * 6371000 * math.asin(math.sqrt(x))


def _card(p: dict[str, Any], dist: float | None = None) -> dict[str, Any]:
    return {"id": p["id"], "typeId": p["typeId"], "type": p["type"], "title": p["title"], "addr": p["addr"],
            "area": short_area(p["addr"]), "img": "", "lat": p["lat"], "lng": p["lng"],
            "dist": round(dist) if dist is not None else None, "sample": True}


def _of_type(type_id: str) -> list[dict[str, Any]]:
    return [p for p in SAMPLE_PLACES if not type_id or p["typeId"] == type_id]


def sample_near(lat: float, lng: float, type_id: str) -> list[dict[str, Any]]:
    """예시 장소를 가까운 순서로 (거리 제한 없이) 보여줘요."""
    rows = sorted(_of_type(type_id), key=lambda p: _dist_m(lat, lng, p["lat"], p["lng"]))
    return [_card(p, _dist_m(lat, lng, p["lat"], p["lng"])) for p in rows]


def sample_search(q: str, type_id: str) -> list[dict[str, Any]]:
    q = q.replace("예시)", "").strip()
    return [_card(p) for p in _of_type(type_id) if q in p["title"] or q in p["addr"]]


def sample_list(type_id: str) -> list[dict[str, Any]]:
    return [_card(p) for p in _of_type(type_id)]


def sample_region(code: str, type_id: str) -> list[dict[str, Any]]:
    return [_card(p) for p in _of_type(type_id) if p["region"] == code]


def sample_place(place_id: str) -> dict[str, Any] | None:
    p = next((x for x in SAMPLE_PLACES if x["id"] == place_id), None)
    if p is None:
        return None
    return {**_card(p), "tel": "", "overview": p["overview"], "photos": [], "pet": dict(p["pet"])}
