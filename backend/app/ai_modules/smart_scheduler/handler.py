import re
from datetime import date
from difflib import SequenceMatcher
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
from app.ai_modules.smart_scheduler.kakao_place import (
    _has_explicit_region,
    is_kakao_local_configured,
    lookup_best_kakao_place,
    lookup_best_kakao_place_with_status,
    search_kakao_local_places_with_status,
)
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
        "place_name": item.place_name or "",
        "place_phone": item.place_phone or "",
        "place_address": item.place_address or "",
        "place_category": item.place_category or "",
        "place_link": item.place_link or "",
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


def _normalize_compare_text(text: str) -> str:
    cleaned = re.sub(r"[^0-9A-Za-z가-힣\s]", " ", (text or "").lower())
    return re.sub(r"\s+", " ", cleaned).strip()


_SCHEDULER_STOPWORDS: set[str] = {
    "오늘", "내일", "모레", "글피", "이번주", "다음주",
    "월요일", "화요일", "수요일", "목요일", "금요일", "토요일", "일요일",
    "오전", "오후", "저녁", "아침", "점심", "예정", "시작예정", "시작전",
    "진행중", "진행", "준비", "완료", "일정", "관련", "하기", "예약", "방문",
}


def _extract_core_keywords(text: str) -> set[str]:
    na = _normalize_compare_text(text)
    toks = set()
    for t in na.split():
        # Strip common Korean particles at the end of a token
        base = re.sub(r"(에서|에게|까지|부터|으로|로|은|는|이|가|을|를|의|도|와|과|에)$", "", t)
        cand = base if len(base) >= 2 else t
        if len(cand) >= 2 and cand not in _SCHEDULER_STOPWORDS and not cand.isdigit():
            toks.add(cand)
    return toks


def _core_keyword_overlap(a: str, b: str) -> float:
    ka = _extract_core_keywords(a)
    kb = _extract_core_keywords(b)
    if not ka or not kb:
        return 0.0
    inter = ka & kb
    if not inter:
        return 0.0
    # Overlap coefficient: if one short event ('이사') is fully contained in ('이사 준비'), returns 1.0
    return len(inter) / min(len(ka), len(kb))


def _text_similarity(a: str, b: str) -> float:
    na = _normalize_compare_text(a)
    nb = _normalize_compare_text(b)
    if not na or not nb:
        return 0.0
    if na == nb:
        return 1.0
    seq_ratio = SequenceMatcher(None, na, nb).ratio()
    toks_a = set(t for t in na.split() if len(t) >= 2)
    toks_b = set(t for t in nb.split() if len(t) >= 2)
    tok_jaccard = (len(toks_a & toks_b) / len(toks_a | toks_b)) if (toks_a and toks_b) else 0.0
    ca = na.replace(" ", "")
    cb = nb.replace(" ", "")
    bi_a = {ca[i : i + 2] for i in range(max(0, len(ca) - 1))} if len(ca) >= 2 else {ca}
    bi_b = {cb[i : i + 2] for i in range(max(0, len(cb) - 1))} if len(cb) >= 2 else {cb}
    bi_jaccard = (len(bi_a & bi_b) / len(bi_a | bi_b)) if (bi_a and bi_b) else 0.0
    core_overlap = _core_keyword_overlap(a, b)
    return max(seq_ratio, 0.5 * tok_jaccard + 0.5 * bi_jaccard, 0.85 * core_overlap)


def _minutes_of_day(hhmm: str) -> int:
    try:
        hh, mm = str(hhmm or "00:00").split(":", 1)
        return int(hh) * 60 + int(mm)
    except Exception:
        return 0


def _merge_unique_lines(values: list[str], sep: str = "\n", max_len: int = 2000) -> str:
    seen: set[str] = set()
    parts: list[str] = []
    for raw in values:
        txt = str(raw or "").strip()
        if not txt:
            continue
        key = _normalize_compare_text(txt)
        if key and key not in seen:
            seen.add(key)
            parts.append(txt)
    return sep.join(parts)[:max_len]


def _find_similar_groups(items: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """Detect groups of identical or similar schedules so the user can review and merge them."""
    n = len(items)
    if n < 2:
        return []

    parent = list(range(n))

    def find(x: int) -> int:
        while parent[x] != x:
            parent[x] = parent[parent[x]]
            x = parent[x]
        return x

    def union(a: int, b: int) -> None:
        ra, rb = find(a), find(b)
        if ra != rb:
            parent[rb] = ra

    pair_meta: dict[tuple[int, int], tuple[float, str]] = {}

    for i in range(n):
        for j in range(i + 1, n):
            a, b = items[i], items[j]
            title_sim = _text_similarity(a.get("todo_title", ""), b.get("todo_title", ""))
            memo_sim = _text_similarity(a.get("memo_text", ""), b.get("memo_text", ""))
            combined_sim = max(title_sim, memo_sim, 0.65 * title_sim + 0.35 * memo_sim)

            try:
                day_diff = abs(
                    (date.fromisoformat(a["target_date"]) - date.fromisoformat(b["target_date"])).days
                )
            except Exception:
                day_diff = 999
            time_diff = abs(_minutes_of_day(a.get("target_time", "")) - _minutes_of_day(b.get("target_time", "")))

            reason = ""
            matched = False
            if combined_sim >= 0.96:
                matched = True
                reason = "제목/내용이 동일한 일정"
            elif day_diff == 0 and time_diff <= 120 and combined_sim >= 0.42:
                matched = True
                reason = "같은 날짜·비슷한 시각의 유사 일정"
            elif day_diff == 0 and combined_sim >= 0.52:
                matched = True
                reason = "같은 날짜의 유사 일정"
            elif day_diff <= 7 and combined_sim >= 0.68:
                matched = True
                reason = "핵심 내용이 유사한 일정"

            if matched:
                union(i, j)
                pair_meta[(i, j)] = (combined_sim, reason)

    buckets: dict[int, list[int]] = {}
    for idx in range(n):
        root = find(idx)
        buckets.setdefault(root, []).append(idx)

    groups: list[dict[str, Any]] = []
    for idxs in buckets.values():
        if len(idxs) < 2:
            continue
        group_items = [items[k] for k in idxs]
        best_sim = 0.0
        best_reason = "유사한 일정"
        for a_idx in range(len(idxs)):
            for b_idx in range(a_idx + 1, len(idxs)):
                key = (min(idxs[a_idx], idxs[b_idx]), max(idxs[a_idx], idxs[b_idx]))
                if key in pair_meta:
                    sim, rsn = pair_meta[key]
                    if sim > best_sim:
                        best_sim = sim
                        best_reason = rsn
        primary = group_items[0]
        merged_memo = _merge_unique_lines([it["memo_text"] for it in group_items], sep="\n---\n", max_len=2000)
        groups.append(
            {
                "group_id": "grp-" + "-".join(str(it["id"]) for it in group_items),
                "similarity_percent": int(round(min(1.0, best_sim) * 100)),
                "reason": best_reason,
                "items": group_items,
                "suggested_primary_id": primary["id"],
                "suggested_title": primary["todo_title"],
                "suggested_date": primary["target_date"],
                "suggested_time": primary["target_time"],
                "suggested_status": primary["status"],
                "suggested_memo": merged_memo,
            }
        )

    groups.sort(key=lambda g: (-g["similarity_percent"], g["items"][0]["target_date"], g["items"][0]["target_time"]))
    return groups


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
                "similar_groups": _find_similar_groups(items),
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

            default_region = str(payload.get("default_region") or "").strip()
            analyzed = await analyze_memo_with_llm(memo_text)
            place, place_error = await lookup_best_kakao_place_with_status(
                memo_text,
                todo_title=analyzed["todo_title"],
                explicit_place=analyzed.get("place_query", ""),
                default_region=default_region,
            )
            analysis_detail = analyzed["analysis_detail"]
            if place.get("name"):
                place_line = f"• 카카오 장소 자동 조회: {place['name']}"
                if place.get("phone"):
                    place_line += f" (전화: {place['phone']})"
                if place.get("address"):
                    place_line += f" · {place['address']}"
                analysis_detail = f"{analysis_detail}\n{place_line}".strip()

            record = ScheduleMemo(
                user_id=user_id,
                memo_text=memo_text,
                target_date=analyzed["target_date"],
                target_time=analyzed["target_time"],
                status=analyzed["status"],
                todo_title=analyzed["todo_title"],
                todo_summary=analyzed["todo_summary"],
                analysis_detail=analysis_detail,
                place_name=place.get("name", ""),
                place_phone=place.get("phone", ""),
                place_address=place.get("address", ""),
                place_category=place.get("category", ""),
                place_link=place.get("link", ""),
                provider=analyzed["provider"],
                model=analyzed["model"],
            )
            db.add(record)
            db.commit()
            db.refresh(record)

            items = _query_user_items(db, user_id)
            return {
                "created": _serialize_item(record),
                "place_error": place_error,
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "similar_groups": _find_similar_groups(items),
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

            has_explicit_place = any(
                k in payload for k in ("place_name", "place_phone", "place_address", "place_category", "place_link")
            )
            if has_explicit_place:
                if "place_name" in payload and payload["place_name"] is not None:
                    record.place_name = str(payload["place_name"]).strip()[:200]
                if "place_phone" in payload and payload["place_phone"] is not None:
                    record.place_phone = str(payload["place_phone"]).strip()[:64]
                if "place_address" in payload and payload["place_address"] is not None:
                    record.place_address = str(payload["place_address"]).strip()[:300]
                if "place_category" in payload and payload["place_category"] is not None:
                    record.place_category = str(payload["place_category"]).strip()[:160]
                if "place_link" in payload and payload["place_link"] is not None:
                    record.place_link = str(payload["place_link"]).strip()[:500]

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
                    place_error = ""
                    if not has_explicit_place:
                        default_region = str(payload.get("default_region") or "").strip()
                        place, place_error = await lookup_best_kakao_place_with_status(
                            new_memo,
                            todo_title=record.todo_title,
                            explicit_place=analyzed.get("place_query", ""),
                            default_region=default_region,
                        )
                        if place.get("name"):
                            record.place_name = place.get("name", "")
                            record.place_phone = place.get("phone", "")
                            record.place_address = place.get("address", "")
                            record.place_category = place.get("category", "")
                            record.place_link = place.get("link", "")

            db.add(record)
            db.commit()
            db.refresh(record)

            items = _query_user_items(
                db,
                user_id,
                auto_mark_overdue=("status" not in payload or payload["status"] is None),
            )
            return {
                "updated": _serialize_item(record),
                "place_error": place_error if "place_error" in locals() else "",
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "similar_groups": _find_similar_groups(items),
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
                "similar_groups": _find_similar_groups(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "merge_items":
            raw_ids = payload.get("item_ids")
            if not isinstance(raw_ids, list):
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="병합할 일정들의 item_ids 목록이 필요합니다.",
                )
            unique_ids: list[int] = []
            for rid in raw_ids:
                if isinstance(rid, int) and rid not in unique_ids:
                    unique_ids.append(rid)
            if len(unique_ids) < 2:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="하나로 합치려면 2개 이상의 일정을 선택해야 합니다.",
                )

            rows = (
                db.query(ScheduleMemo)
                .filter(ScheduleMemo.user_id == user_id, ScheduleMemo.id.in_(unique_ids))
                .all()
            )
            by_id = {r.id: r for r in rows}
            if len(by_id) != len(unique_ids):
                raise HTTPException(
                    status_code=status.HTTP_404_NOT_FOUND,
                    detail="선택한 일정 중 일부를 찾을 수 없습니다.",
                )

            ordered_rows = [by_id[i] for i in unique_ids]
            primary_id = payload.get("primary_id")
            primary = by_id.get(primary_id) if isinstance(primary_id, int) else ordered_rows[0]
            if primary is None:
                primary = ordered_rows[0]

            if payload.get("target_date"):
                primary.target_date = _validate_target_date(str(payload["target_date"]))
            if payload.get("target_time"):
                primary.target_time = _validate_target_time(str(payload["target_time"]))
            if payload.get("status"):
                raw_st = re.sub(r"\s+", "", str(payload["status"]))
                if raw_st not in VALID_ALL_STATUSES:
                    raise HTTPException(
                        status_code=status.HTTP_400_BAD_REQUEST,
                        detail=f"상태는 {', '.join(VALID_ALL_STATUSES)} 중 하나여야 합니다.",
                    )
                primary.status = normalize_status(raw_st, allow_done=True)

            if payload.get("todo_title"):
                new_title = str(payload["todo_title"]).strip()
                if new_title:
                    primary.todo_title = new_title[:200]

            if payload.get("memo_text"):
                new_memo = str(payload["memo_text"]).strip()
                if new_memo:
                    primary.memo_text = new_memo[:2000]
            else:
                primary.memo_text = _merge_unique_lines(
                    [r.memo_text for r in ordered_rows], sep="\n---\n", max_len=2000
                )

            primary.todo_summary = _merge_unique_lines(
                [r.todo_summary for r in ordered_rows], sep=" / ", max_len=600
            )
            merge_note = f"[병합됨] 동일·유사 일정 {len(ordered_rows)}건이 하나로 통합되었습니다."
            primary.analysis_detail = _merge_unique_lines(
                [merge_note, *[r.analysis_detail for r in ordered_rows]], sep="\n", max_len=1500
            )
            if not primary.place_name:
                for r in ordered_rows:
                    if r.place_name:
                        primary.place_name = r.place_name
                        primary.place_phone = r.place_phone
                        primary.place_address = r.place_address
                        primary.place_category = r.place_category
                        primary.place_link = r.place_link
                        break
            elif not primary.place_phone:
                for r in ordered_rows:
                    if r.place_phone:
                        primary.place_phone = r.place_phone
                        break

            removed_ids: list[int] = []
            for r in ordered_rows:
                if r.id != primary.id:
                    removed_ids.append(r.id)
                    db.delete(r)
            db.add(primary)
            db.commit()
            db.refresh(primary)

            items = _query_user_items(
                db,
                user_id,
                auto_mark_overdue=(not bool(payload.get("status"))),
            )
            return {
                "merged": _serialize_item(primary),
                "removed_ids": removed_ids,
                "items": items,
                "dates_summary": _build_dates_summary(items),
                "similar_groups": _find_similar_groups(items),
                "today_kst": today_kst,
                "provider": client.provider,
                "model": active_model,
            }

        if action == "search_place":
            query = str(payload.get("query") or "").strip()
            if not query:
                raise HTTPException(
                    status_code=status.HTTP_400_BAD_REQUEST,
                    detail="검색할 상점 또는 장소명을 입력해 주세요.",
                )
            default_region = str(payload.get("default_region") or "").strip()
            if default_region and not _has_explicit_region(query):
                places, kakao_error = await search_kakao_local_places_with_status(
                    f"{default_region} {query}".strip(), size=5
                )
                if not kakao_error and not places:
                    places, kakao_error = await search_kakao_local_places_with_status(query, size=5)
            else:
                places, kakao_error = await search_kakao_local_places_with_status(query, size=5)
            return {
                "query": query,
                "places": places,
                "error": kakao_error,
                "kakao_configured": is_kakao_local_configured(),
            }

        raise HTTPException(
            status_code=status.HTTP_400_BAD_REQUEST,
            detail=f"지원하지 않는 action입니다: {action}",
        )
    finally:
        db.close()
