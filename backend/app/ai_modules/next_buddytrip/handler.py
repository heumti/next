"""BuddyTrip(next-buddytrip) 백엔드 핸들러.

반려동물과 함께 갈 수 있는 곳(한국관광공사 반려동물 동반여행)과 날씨(기상청)를 안내하고,
로그인한 사용자의 '프로필 · 다녀온 곳(사진 · 메모) · 찜 · 여행 코스(준비물)'를 서비스 전용 DB 에 저장해요.
AI(OpenAI) 호출은 하지 않아요. 공공데이터 API 는 무료예요.

POST /api/ai-apps/next-buddytrip/run 의 payload.action
[장소 · 날씨]  (키가 없으면 예시 장소 8곳)
- "near"        : 내 주변 장소 (lat, lng, type, radius)
- "search"      : 이름으로 찾기 (q, type)
- "list"        : 추천 장소 - 위치를 모를 때 (type)
- "region"      : 지역별 목록 (code=법정동 시·도 코드, type, page)
- "place"       : 장소 상세 + 반려동물 동반 조건 + 사진 (id)
- "weather"     : 지금 날씨 (lat, lng)
[내 기록]
- "init"        : 키가 있는지 + 내 기록 전부
- "profile"     : 우리 아이 이름 · 크기 저장 (name, size)
- "like"        : 찜하기 / 취소 (place, on)
- "visit"       : 다녀왔어요 / 기록 지우기 (place, on)
- "memo"        : 다녀온 곳 메모 (id, memo)
- "photo_add"   : 다녀온 곳 사진 추가 - 줄인 JPEG (id, data) 최대 3장
- "photo_del"   : 사진 지우기 (id, index)
- "course_save" : 코스 저장 - 새로 만들기 / 이름 · 순서 · 준비물 바꾸기 (course)
- "course_delete": 코스 지우기 (id)
"""

import json
import time
from typing import Any, Literal, Optional

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError, field_validator

from app.ai_modules.next_buddytrip import public_api as api
from app.ai_modules.next_buddytrip import samples
from app.ai_modules.next_buddytrip.db import (
    BuddytripCourse,
    BuddytripPlace,
    BuddytripProfile,
    get_next_buddytrip_session,
)

SIZES = ("소형견", "중형견", "대형견", "고양이", "기타")
TYPE_IDS = ("", "12", "14", "15", "28", "32", "38", "39")
MAX_PLACES = 500          # 찜 · 다녀온 곳 각각
MAX_COURSES = 30
MAX_PHOTOS = 3
MAX_PHOTO_CHARS = 400_000  # 640px 로 줄인 JPEG 한 장이면 보통 100KB 안팎이에요
NO_KEY_NOTE = "공공데이터 키가 없어서 예시 장소를 보여줘요."


# ---------------------------------------------------------
# 입력 모양
# ---------------------------------------------------------
TypeId = Literal["", "12", "14", "15", "28", "32", "38", "39"]


class NearRequest(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)
    type: TypeId = ""
    radius: int = Field(10000, ge=500, le=20000)


class SearchRequest(BaseModel):
    q: str = Field("", max_length=40)
    type: TypeId = ""


class ListRequest(BaseModel):
    type: TypeId = ""


class RegionRequest(BaseModel):
    code: str = Field(..., pattern=r"^\d{2}$")
    type: TypeId = ""
    page: int = Field(1, ge=1, le=50)


class IdRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=40, pattern=r"^(\d+|sample-\d+)$")


class WeatherRequest(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class PlaceInfo(BaseModel):
    """저장하는 장소 요약 (화면에 다시 그릴 만큼만)"""

    id: str = Field(..., min_length=1, max_length=40, pattern=r"^(\d+|sample-\d+)$")
    title: str = Field("", max_length=120)
    area: str = Field("", max_length=40)
    img: str = Field("", max_length=500)
    type: str = Field("", max_length=10)
    typeId: str = Field("", max_length=4)
    lat: Optional[float] = Field(None, ge=-90, le=90)
    lng: Optional[float] = Field(None, ge=-180, le=180)

    @field_validator("img")
    @classmethod
    def only_web_image(cls, v: str) -> str:
        if v and not v.startswith(("https://", "http://")):
            raise ValueError("사진 주소가 올바르지 않아요")
        return v


class ProfileRequest(BaseModel):
    name: str = Field("", max_length=10)
    size: Literal["소형견", "중형견", "대형견", "고양이", "기타"] = "중형견"


class ToggleRequest(BaseModel):
    place: PlaceInfo
    on: bool


class MemoRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    memo: str = Field("", max_length=200)


class PhotoAddRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    data: str = Field(..., max_length=MAX_PHOTO_CHARS)

    @field_validator("data")
    @classmethod
    def only_jpeg(cls, v: str) -> str:
        if not v.startswith("data:image/jpeg;base64,"):
            raise ValueError("JPEG 사진만 올릴 수 있어요")
        return v


class PhotoDelRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=40)
    index: int = Field(..., ge=0, le=MAX_PHOTOS - 1)


class CheckItem(BaseModel):
    t: str = Field(..., min_length=1, max_length=20)
    e: str = Field("📝", max_length=8)
    done: bool = False


class Course(BaseModel):
    id: str = Field(..., min_length=1, max_length=30, pattern=r"^[A-Za-z0-9_-]+$")
    name: str = Field(..., min_length=1, max_length=20)
    items: list[PlaceInfo] = Field(default_factory=list, max_length=50)
    check: list[CheckItem] = Field(default_factory=list, max_length=60)


class CourseSaveRequest(BaseModel):
    course: Course


class CourseDeleteRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=30)


def _parse(model, payload):
    # 입력 오류는 4xx 로 돌려줘요 (502 장애로 오인하지 않게, restriction.md §3.3)
    try:
        return model(**payload)
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False))


def _now_ms() -> int:
    return int(time.time() * 1000)


# ---------------------------------------------------------
# 내 기록 읽기
# ---------------------------------------------------------
def _place_out(row: BuddytripPlace) -> dict[str, Any]:
    out = {**json.loads(row.info or "{}"), "id": row.place_id, "t": row.t}
    if row.kind == "visit":
        out["memo"] = row.memo
        out["photos"] = json.loads(row.photos or "[]")
    return out


def _course_out(row: BuddytripCourse) -> dict[str, Any]:
    return {"id": row.course_id, "name": row.name, "items": json.loads(row.items or "[]"),
            "check": json.loads(row.checklist or "[]")}


def _records(db, user_id: int) -> dict[str, Any]:
    prof = db.get(BuddytripProfile, user_id)
    visited: dict[str, Any] = {}
    liked: dict[str, Any] = {}
    for row in db.query(BuddytripPlace).filter(BuddytripPlace.user_id == user_id).all():
        (visited if row.kind == "visit" else liked)[row.place_id] = _place_out(row)
    courses = [
        _course_out(r)
        for r in db.query(BuddytripCourse).filter(BuddytripCourse.user_id == user_id).order_by(BuddytripCourse.id).all()
    ]
    return {
        "profile": {"name": prof.name, "size": prof.size} if prof else None,
        "visited": visited,
        "liked": liked,
        "courses": courses,
    }


def _get_visit(db, user_id: int, place_id: str) -> BuddytripPlace:
    row = (
        db.query(BuddytripPlace)
        .filter(BuddytripPlace.user_id == user_id, BuddytripPlace.kind == "visit", BuddytripPlace.place_id == place_id)
        .first()
    )
    if row is None:
        raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="다녀온 기록을 찾을 수 없어요.")
    return row


# ---------------------------------------------------------
# 장소 · 날씨
# ---------------------------------------------------------
async def _places(action: str, payload: dict[str, Any]) -> dict[str, Any]:
    has_key = api.has_key()
    try:
        if action == "near":
            req = _parse(NearRequest, payload)
            items = await api.near(req.lat, req.lng, req.type, req.radius) if has_key else samples.sample_near(req.lat, req.lng, req.type)
            return {"ok": True, "items": items, "sample": not has_key, "note": "" if has_key else NO_KEY_NOTE}
        if action == "search":
            req = _parse(SearchRequest, payload)
            q = req.q.strip()
            if not q:
                return {"ok": True, "items": [], "sample": not has_key}
            items = await api.search(q, req.type) if has_key else samples.sample_search(q, req.type)
            return {"ok": True, "items": items, "sample": not has_key}
        if action == "list":
            req = _parse(ListRequest, payload)
            items = await api.recommend(req.type) if has_key else samples.sample_list(req.type)
            return {"ok": True, "items": items, "sample": not has_key, "note": "" if has_key else NO_KEY_NOTE}
        if action == "region":
            req = _parse(RegionRequest, payload)
            if has_key:
                data = await api.region(req.code, req.type, req.page)
            else:
                items = samples.sample_region(req.code, req.type) if req.page == 1 else []
                data = {"items": items, "total": len(samples.sample_region(req.code, req.type))}
            return {"ok": True, **data, "sample": not has_key}
    except api.ApiError as exc:
        return {"ok": False, "message": api.friendly(exc), "items": []}
    raise HTTPException(status_code=422, detail="알 수 없는 요청이에요.")


async def _place_detail(payload: dict[str, Any]) -> dict[str, Any]:
    req = _parse(IdRequest, payload)
    if req.id.startswith("sample-"):
        detail = samples.sample_place(req.id)
    else:
        if not api.has_key():
            return {"ok": False, "message": "공공데이터 키가 없어서 장소 정보를 볼 수 없어요."}
        try:
            detail = await api.place(req.id)
        except api.ApiError as exc:
            return {"ok": False, "message": api.friendly(exc)}
    if detail is None:
        return {"ok": False, "message": "그 장소를 찾지 못했어요."}
    return {"ok": True, "place": detail}


async def _weather(payload: dict[str, Any]) -> dict[str, Any]:
    req = _parse(WeatherRequest, payload)
    if not (32 < req.lat < 39.5 and 124 < req.lng < 132):
        return {"ok": False, "message": "우리나라 안의 위치가 아니에요."}
    if not api.has_key("weather"):
        return {"ok": False, "message": "공공데이터 키(BUDDYTRIP_WEATHER_KEY)가 없어서 날씨를 볼 수 없어요."}
    try:
        return {"ok": True, "weather": await api.weather(req.lat, req.lng)}
    except api.ApiError as exc:
        return {"ok": False, "message": api.friendly(exc)}


# ---------------------------------------------------------
# 내 기록 바꾸기
# ---------------------------------------------------------
def _save_records(action: str, payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    db = get_next_buddytrip_session()
    try:
        if action == "profile":
            req = _parse(ProfileRequest, payload)
            prof = db.get(BuddytripProfile, user_id)
            if prof is None:
                prof = BuddytripProfile(user_id=user_id)
                db.add(prof)
            prof.name = req.name.strip() or "우리 아이"
            prof.size = req.size
            db.commit()
            return {"profile": {"name": prof.name, "size": prof.size}}

        if action in ("like", "visit"):
            req = _parse(ToggleRequest, payload)
            kind = action
            row = (
                db.query(BuddytripPlace)
                .filter(BuddytripPlace.user_id == user_id, BuddytripPlace.kind == kind, BuddytripPlace.place_id == req.place.id)
                .first()
            )
            if not req.on:
                if row is not None:
                    db.delete(row)
                    db.commit()
                return {"id": req.place.id, "on": False}
            if row is None:
                count = db.query(BuddytripPlace).filter(BuddytripPlace.user_id == user_id, BuddytripPlace.kind == kind).count()
                if count >= MAX_PLACES:
                    raise HTTPException(status_code=422, detail=f"최대 {MAX_PLACES}곳까지 저장할 수 있어요.")
                row = BuddytripPlace(user_id=user_id, kind=kind, place_id=req.place.id, t=_now_ms())
                db.add(row)
            info = req.place.model_dump(exclude={"id"})
            row.info = json.dumps(info, ensure_ascii=False)
            db.commit()
            return {"id": req.place.id, "on": True, "item": _place_out(row)}

        if action == "memo":
            req = _parse(MemoRequest, payload)
            row = _get_visit(db, user_id, req.id)
            row.memo = req.memo.strip()
            db.commit()
            return {"item": _place_out(row)}

        if action == "photo_add":
            req = _parse(PhotoAddRequest, payload)
            row = _get_visit(db, user_id, req.id)
            photos = json.loads(row.photos or "[]")
            if len(photos) >= MAX_PHOTOS:
                raise HTTPException(status_code=422, detail=f"사진은 {MAX_PHOTOS}장까지 올릴 수 있어요.")
            photos.append(req.data)
            row.photos = json.dumps(photos)
            db.commit()
            return {"item": _place_out(row)}

        if action == "photo_del":
            req = _parse(PhotoDelRequest, payload)
            row = _get_visit(db, user_id, req.id)
            photos = json.loads(row.photos or "[]")
            if req.index >= len(photos):
                raise HTTPException(status_code=404, detail="그 사진을 찾을 수 없어요.")
            photos.pop(req.index)
            row.photos = json.dumps(photos)
            db.commit()
            return {"item": _place_out(row)}

        if action == "course_save":
            req = _parse(CourseSaveRequest, payload)
            c = req.course
            row = (
                db.query(BuddytripCourse)
                .filter(BuddytripCourse.user_id == user_id, BuddytripCourse.course_id == c.id)
                .first()
            )
            if row is None:
                count = db.query(BuddytripCourse).filter(BuddytripCourse.user_id == user_id).count()
                if count >= MAX_COURSES:
                    raise HTTPException(status_code=422, detail=f"코스는 {MAX_COURSES}개까지 만들 수 있어요.")
                row = BuddytripCourse(user_id=user_id, course_id=c.id)
                db.add(row)
            row.name = c.name.strip()
            row.items = json.dumps([p.model_dump() for p in c.items], ensure_ascii=False)
            row.checklist = json.dumps([x.model_dump() for x in c.check], ensure_ascii=False)
            db.commit()
            return {"course": _course_out(row)}

        if action == "course_delete":
            req = _parse(CourseDeleteRequest, payload)
            db.query(BuddytripCourse).filter(
                BuddytripCourse.user_id == user_id, BuddytripCourse.course_id == req.id
            ).delete()
            db.commit()
            return {"id": req.id, "deleted": True}
    finally:
        db.close()
    raise HTTPException(status_code=422, detail="알 수 없는 요청이에요.")


# ---------------------------------------------------------
# 들어오는 곳
# ---------------------------------------------------------
async def run_next_buddytrip(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for next-buddytrip: 반려동물 동반 여행 안내 + 내 기록."""
    payload = dict(payload or {})
    action = str(payload.pop("action", "") or "init").strip().lower()

    if action == "init":
        db = get_next_buddytrip_session()
        try:
            return {"action": "init", "has_key": api.has_key(), **_records(db, user_id)}
        finally:
            db.close()

    if action in ("near", "search", "list", "region"):
        return {"action": action, **(await _places(action, payload))}

    if action == "place":
        return {"action": "place", **(await _place_detail(payload))}

    if action == "weather":
        return {"action": "weather", **(await _weather(payload))}

    if action in ("profile", "like", "visit", "memo", "photo_add", "photo_del", "course_save", "course_delete"):
        return {"action": action, **_save_records(action, payload, user_id)}

    raise HTTPException(status_code=422, detail=f"알 수 없는 action 이에요: {action[:30]}")
