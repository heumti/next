"""GreenWays(next-greenways) 백엔드 핸들러.

전국 둘레길(두루누비) · 자전거길(전국자전거도로표준데이터)을 안내하고,
로그인한 사용자의 '완주 기록 · 종주 목표'를 서비스 전용 DB 에 저장해요.
AI(OpenAI) 호출은 하지 않아요. 공공데이터 API 는 무료예요.

POST /api/ai-apps/next-greenways/run 의 payload.action
- "init"        : 키가 있는지 + 내 기록(완주한 길, 종주 상태)
- "walks"       : 둘레길 목록 (키가 없으면 예시 길)
- "bikes"       : 자전거길 목록 (CSV 파일, 키 필요 없음)
- "route"       : 길 하나의 자세한 정보 + 지도 모양 (id)
- "shapes"      : 지도 탭용 둘레길 모양 (받아 둔 것만, 나머지는 뒤에서 받아요)
- "photo"       : 길 사진 (id)
- "place_photo" : 장소 이름으로 사진 (keyword, sido) - 종주 탭 고정 사진
- "weather"     : 오늘 · 내일 날씨 (lat, lng)
- "mark"        : 내 기록 바꾸기 (kind=done|jongju, item_id, status=go|done|none)
"""

import asyncio
from datetime import datetime, timedelta, timezone
from typing import Any, Literal

from fastapi import HTTPException, status
from pydantic import BaseModel, Field, ValidationError

from app.ai_modules.next_greenways import public_api as api
from app.ai_modules.next_greenways.bikes import find_bike, load_bikes
from app.ai_modules.next_greenways.db import GreenwaysMark, get_next_greenways_session
from app.ai_modules.next_greenways.samples import SAMPLE_WALKS

LIST_FIELDS = ("id", "type", "route", "name", "region", "sigun", "km", "time", "level", "cycle", "themes", "desc", "sample", "approx")
KST = timezone(timedelta(hours=9))


class IdRequest(BaseModel):
    id: str = Field(..., min_length=1, max_length=60)


class PlacePhotoRequest(BaseModel):
    keyword: str = Field(..., min_length=1, max_length=40)
    sido: str = Field("", max_length=10)


class WeatherRequest(BaseModel):
    lat: float = Field(..., ge=-90, le=90)
    lng: float = Field(..., ge=-180, le=180)


class MarkRequest(BaseModel):
    kind: Literal["done", "jongju"]
    item_id: str = Field(..., min_length=1, max_length=60)
    status: Literal["go", "done", "none"]
    name: str = Field("", max_length=80)
    route_type: Literal["walk", "bike", ""] = ""
    region: str = Field("", max_length=40)
    km: float = Field(0, ge=0, le=10000)


def _bad_request(exc: ValidationError) -> HTTPException:
    # 입력 오류는 4xx 로 돌려줘요 (502 장애로 오인하지 않게, restriction.md §3.3)
    return HTTPException(status_code=422, detail=exc.errors(include_url=False))


def _parse(model, payload):
    try:
        return model(**payload)
    except ValidationError as exc:
        raise _bad_request(exc)


def _lean(route: dict[str, Any]) -> dict[str, Any]:
    out = {k: route[k] for k in LIST_FIELDS if k in route}
    if route.get("start"):
        out["start"] = route["start"]
    if route.get("type") == "bike" and route.get("end") and route.get("approx"):
        out["end"] = route["end"]
    return out


async def _walks() -> tuple[list[dict[str, Any]], bool, str]:
    """(둘레길 목록, 예시인지, 안내 글)"""
    if not api.has_key():
        return list(SAMPLE_WALKS), True, "공공데이터 키가 없어서 예시 둘레길을 보여줘요."
    try:
        return await api.get_courses(), False, ""
    except api.ApiError as exc:
        return list(SAMPLE_WALKS), True, f"둘레길을 불러오지 못해서 예시 길을 보여줘요. ({api.hide_key(str(exc))[:80]})"


async def _find_route(route_id: str) -> dict[str, Any] | None:
    if route_id.startswith("bike_"):
        return find_bike(route_id)
    if route_id.startswith("sample-"):
        return next((w for w in SAMPLE_WALKS if w["id"] == route_id), None)
    walks, _, _ = await _walks()
    return next((w for w in walks if w["id"] == route_id), None)


def _approx_shape(route: dict[str, Any]) -> dict[str, Any]:
    start = route.get("start")
    end = route.get("end") or start
    if not start:
        return {"ok": False, "reason": "이 길은 지도 경로가 없어요"}
    return {"ok": True, "approx": True, "start": start, "end": end, "km": route.get("km", 0),
            "line": [start, end], "mini": [start, end], "ele": None, "ele_min": None, "ele_max": None}


def _marks(db, user_id: int) -> dict[str, Any]:
    rows = db.query(GreenwaysMark).filter(GreenwaysMark.user_id == user_id).all()
    done: dict[str, Any] = {}
    jongju: dict[str, Any] = {}
    for r in rows:
        if r.kind == "done":
            done[r.item_id] = {"date": r.date, "name": r.name, "type": r.route_type, "region": r.region, "km": r.km}
        else:
            jongju[r.item_id] = {"st": r.status, "date": r.date}
    return {"done": done, "jongju": jongju}


async def run_next_greenways(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for next-greenways: 둘레길 · 자전거길 안내 + 내 기록."""
    payload = payload or {}
    action = str(payload.get("action") or "init").strip().lower()

    if action == "init":
        db = get_next_greenways_session()
        try:
            return {"action": "init", "has_key": api.has_key(), **_marks(db, user_id)}
        finally:
            db.close()

    if action == "walks":
        walks, sample, note = await _walks()
        return {"action": "walks", "sample": sample, "note": note, "routes": [_lean(w) for w in walks]}

    if action == "bikes":
        bikes = load_bikes()
        note = "" if bikes else "자전거길 파일을 찾지 못했어요."
        return {"action": "bikes", "note": note, "routes": [_lean(b) for b in bikes]}

    if action == "route":
        req = _parse(IdRequest, payload)
        route = await _find_route(req.id)
        if route is None:
            raise HTTPException(status_code=status.HTTP_404_NOT_FOUND, detail="길을 찾을 수 없어요.")
        if route.get("approx") or route.get("sample"):
            shape = _approx_shape(route)
        else:
            shape = await api.get_shape(route)
            shape = {k: v for k, v in shape.items() if k != "temporary"}
        detail = {k: v for k, v in route.items() if k not in ("start", "end")}
        return {"action": "route", "route": detail, "shape": shape}

    if action == "shapes":
        walks, sample, _ = await _walks()
        if sample:
            minis = {w["id"]: {"start": w["start"], "mini": [w["start"], w["end"]]} for w in walks}
            return {"action": "shapes", "shapes": minis, "done": len(minis), "total": len(minis)}
        minis = api.cached_minis(walks)
        if len(minis) < len([w for w in walks if w.get("gpx")]):
            asyncio.ensure_future(api.warm_shapes(walks))  # 남은 것은 뒤에서 받아요
        return {"action": "shapes", "shapes": minis, "done": len(minis), "total": len(walks)}

    if action == "photo":
        req = _parse(IdRequest, payload)
        route = await _find_route(req.id)
        if route is None or route.get("sample"):
            return {"action": "photo", "photo": None, "retry": False}
        return {"action": "photo", **(await api.route_photo(route))}

    if action == "place_photo":
        req = _parse(PlacePhotoRequest, payload)
        return {"action": "place_photo", **(await api.place_photo(req.keyword, req.sido.strip()))}

    if action == "weather":
        req = _parse(WeatherRequest, payload)
        return {"action": "weather", **(await api.get_weather(req.lat, req.lng))}

    if action == "mark":
        req = _parse(MarkRequest, payload)
        if req.kind == "done" and req.status == "go":
            raise HTTPException(status_code=422, detail="완주 기록은 done 또는 none 만 쓸 수 있어요.")
        db = get_next_greenways_session()
        try:
            row = (
                db.query(GreenwaysMark)
                .filter(GreenwaysMark.user_id == user_id, GreenwaysMark.kind == req.kind, GreenwaysMark.item_id == req.item_id)
                .first()
            )
            if req.status == "none":
                if row is not None:
                    db.delete(row)
            else:
                today = datetime.now(KST).strftime("%Y-%m-%d")
                if row is None:
                    row = GreenwaysMark(user_id=user_id, kind=req.kind, item_id=req.item_id)
                    db.add(row)
                row.status = req.status
                row.name = req.name.strip()
                row.route_type = req.route_type
                row.region = req.region.strip()
                row.km = req.km
                row.date = today if req.status == "done" else ""
            db.commit()
            return {"action": "mark", **_marks(db, user_id)}
        finally:
            db.close()

    raise HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=f"지원하지 않는 action 입니다: {action}")
