import re
from datetime import date
from typing import Any

from fastapi import HTTPException, status

from app.ai_modules.smart_scheduler.analyzer import (
    VALID_ALL_STATUSES,
    analyze_memo_with_llm,
    current_kst_now,
    normalize_status,
    resolve_scheduler_model,
)
from app.ai_modules.smart_scheduler.db import ScheduleMemo, get_smart_scheduler_session
from app.core.openai_client import get_openai_client


def _is_past_target(target_date: str, target_time: str, now_kst) -> bool:
    return (target_date, target_time) < (
        now_kst.strftime("%Y-%m-%d"),
        now_kst.strftime("%H:%M"),
    )


def _serialize_item(item: ScheduleMemo, now_kst=None) -> dict[str, Any]:
    now = now_kst or current_kst_now()
    is_overdue = (
        item.status not in ("완료", "미완료종료")
        and _is_past_target(item.target_date, item.target_time, now)
    )
    return {
        "id": item.id,
        "memo_text": item.memo_text,
        "target_date": item.target_date,
        "target_time": item.target_time,
        "status": item.status,
        "is_overdue": is_overdue,
        "todo_title": item.todo_title,
        "todo_summary": item.todo_summary,
        "analysis_detail": item.analysis_detail,
        "provider": item.provider,
        "model": item.model,
        "created_at": item.created_at.isoformat() if item.created_at else None,
        "updated_at": item.updated_at.isoformat() if item.updated_at else None,
    }


def _build_dates_summary(items: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    summary: dict[str, dict[str, Any]] = {}
    for it in items:
        d = it["target_date"]
        if d not in summary:
            summary[d] = {
                "total": 0,
                "statuses": {st: 0 for st in VALID_ALL_STATUSES},
            }
        summary[d]["total"] += 1
        st = it["status"] if it["status"] in VALID_ALL_STATUSES else "시작전"
        summary[d]["statuses"][st] += 1
    return summary


def _query_user_items(db, user_id: int, auto_mark_overdue: bool = True) -> list[dict[str, Any]]:
    now = current_kst_now()
    rows = (
        db.query(ScheduleMemo)
        .filter(ScheduleMemo.user_id == user_id)
        .order_by(
            ScheduleMemo.target_date.asc(),
            ScheduleMemo.target_time.asc(),
            ScheduleMemo.id.asc(),
        )
        .all()
    )
    if auto_mark_overdue:
        changed = False
        for r in rows:
            if r.status in ("시작전", "진행중", "시작예정") and _is_past_target(
                r.target_date, r.target_time, now
            ):
                r.status = "지연중"
                db.add(r)
                changed = True
        if changed:
            db.commit()
    return [_serialize_item(r, now) for r in rows]


def _validate_target_date(raw: str) -> str:
    val = (raw or "").strip()
    if not re.fullmatch(r"20\d{2}-\d{2}-\d{2}", val):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="목표 날짜는 YYYY-MM-DD 형식이어야 합니다.",
        )
    try:
        date.fromisoformat(val)
    except ValueError:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="유효하지 않은 날짜입니다.",
        )
    return val


def _validate_target_time(raw: str) -> str:
    val = (raw or "").strip()
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", val)
    if not m:
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="목표 시각은 HH:MM 형식이어야 합니다.",
        )
    hh, mm = int(m.group(1)), int(m.group(2))
    if not (0 <= hh <= 23 and 0 <= mm <= 59):
        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail="유효하지 않은 시각입니다.",
        )
    return f"{hh:02d}:{mm:02d}"


async def run_smart_scheduler(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for AI Service 05 (app-05): AI Smart Memo Scheduler."""
    action = str(payload.get("action") or "list_items").strip()
    client = get_openai_client()
    active_model = resolve_scheduler_model(client)
    today_kst = current_kst_now().date().isoformat()

    db = get_smart_scheduler_session()
    try:
        if action == "list_items":
            items = _query_user_items(db, user_id)
            return {
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "create_from_memo":
            memo_text = str(payload.get("memo_text") or "").strip()
            if not memo_text:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="분석할 일정 메모를 입력해 주세요.",
                )
            if len(memo_text) > 2000:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="메모는 2,000자 이하로 입력해 주세요.",
                )

            analyzed = await analyze_memo_with_llm(memo_text)
            record = ScheduleMemo(
                user_id=user_id,
                memo_text=memo_text,
                target_date=analyzed["target_date"],
                target_time=analyzed["target_time"],
                status=analyzed["status"],
                todo_title=analyzed["todo_title"],
                todo_summary=analyzed["todo_summary"],
                analysis_detail=analyzed["analysis_detail"],
                provider=analyzed["provider"],
                model=analyzed["model"],
            )
            db.add(record)
            db.commit()
            db.refresh(record)

            items = _query_user_items(db, user_id)
            return {
                "created": _serialize_item(record),
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "update_item":
            item_id = payload.get("item_id")
            if not isinstance(item_id, int):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="수정할 일정의 item_id가 필요합니다.",
                )
            record = (
                db.query(ScheduleMemo)
                .filter(ScheduleMemo.id == item_id, ScheduleMemo.user_id == user_id)
                .first()
            )
            if record is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="해당 일정을 찾을 수 없습니다.",
                )

            if "status" in payload and payload["status"] is not None:
                raw_status = re.sub(r"\s+", "", str(payload["status"]))
                if raw_status not in VALID_ALL_STATUSES:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"상태는 {', '.join(VALID_ALL_STATUSES)} 중 하나여야 합니다.",
                    )
                record.status = normalize_status(raw_status, allow_done=True)

            if "target_date" in payload and payload["target_date"] is not None:
                record.target_date = _validate_target_date(str(payload["target_date"]))

            if "target_time" in payload and payload["target_time"] is not None:
                record.target_time = _validate_target_time(str(payload["target_time"]))

            if "todo_title" in payload and payload["todo_title"] is not None:
                new_title = str(payload["todo_title"]).strip()
                if not new_title:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="할일 제목은 비워 둘 수 없습니다.",
                    )
                record.todo_title = new_title[:200]

            if "memo_text" in payload and payload["memo_text"] is not None:
                new_memo = str(payload["memo_text"]).strip()
                if not new_memo:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="메모 내용은 비워 둘 수 없습니다.",
                    )
                if len(new_memo) > 2000:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail="메모는 2,000자 이하로 입력해 주세요.",
                    )
                record.memo_text = new_memo

                reanalyze = payload.get("reanalyze", True)
                if reanalyze:
                    analyzed = await analyze_memo_with_llm(new_memo)
                    if "target_date" not in payload or payload["target_date"] is None:
                        record.target_date = analyzed["target_date"]
                    if "target_time" not in payload or payload["target_time"] is None:
                        record.target_time = analyzed["target_time"]
                    if "status" not in payload or payload["status"] is None:
                        record.status = analyzed["status"]
                    if "todo_title" not in payload or payload["todo_title"] is None:
                        record.todo_title = analyzed["todo_title"]
                    record.todo_summary = analyzed["todo_summary"]
                    record.analysis_detail = analyzed["analysis_detail"]
                    record.provider = analyzed["provider"]
                    record.model = analyzed["model"]

            db.add(record)
            db.commit()
            db.refresh(record)

            # Respect explicit status choice on update_item without immediately overriding it
            items = _query_user_items(
                db,
                user_id,
                auto_mark_overdue=("status" not in payload or payload["status"] is None),
            )
            return {
                "updated": _serialize_item(record),
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "delete_item":
            item_id = payload.get("item_id")
            if not isinstance(item_id, int):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="삭제할 일정의 item_id가 필요합니다.",
                )
            record = (
                db.query(ScheduleMemo)
                .filter(ScheduleMemo.id == item_id, ScheduleMemo.user_id == user_id)
                .first()
            )
            if record is None:
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="해당 일정을 찾을 수 없습니다.",
                )
            db.delete(record)
            db.commit()

            items = _query_user_items(db, user_id)
            return {
                "deleted_id": item_id,
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action입니다: {action}",
        )
    finally:
        db.close()
