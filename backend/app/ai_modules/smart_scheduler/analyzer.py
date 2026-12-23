import json
import re
from datetime import date, datetime, timedelta, timezone
from typing import Any, Optional

from app.core.config import get_settings
from app.core.openai_client import get_openai_client

KST = timezone(timedelta(hours=9))
VALID_INITIAL_STATUSES = ("시작전", "진행중", "시작예정", "지연중", "미완료종료")
VALID_ALL_STATUSES = ("시작전", "진행중", "시작예정", "지연중", "미완료종료", "완료")

WEEKDAY_KO = ["월", "화", "수", "목", "금", "토", "일"]
WEEKDAY_MAP = {name: idx for idx, name in enumerate(WEEKDAY_KO)}


def current_kst_now() -> datetime:
    return datetime.now(KST)


def resolve_scheduler_model(client) -> str:
    """Resolve LLM model for Smart Scheduler (custom -> solar-open-100b)."""
    if client.provider == "custom":
        return get_settings().CUSTOM_AI_SCHEDULER_MODEL.strip() or "solar-open-100b"
    return client.default_model


def normalize_status(raw: Optional[str], allow_done: bool = False) -> str:
    cleaned = re.sub(r"\s+", "", str(raw or "")).strip().lower()
    if allow_done and cleaned in ("완료", "done", "completed", "끝남"):
        return "완료"
    if cleaned in ("미완료종료", "미완료", "미완료마감", "incomplete_closed", "incomplete", "closed_incomplete"):
        return "미완료종료"
    if cleaned in ("지연중", "지연", "delayed", "overdue", "마감초과"):
        return "지연중"
    if cleaned in ("진행중", "in_progress", "진행", "작업중"):
        return "진행중"
    if cleaned in ("시작예정", "예정", "scheduled", "upcoming", "예정됨"):
        return "시작예정"
    if cleaned in ("시작전", "not_started", "대기", "미시작"):
        return "시작전"
    return "시작전"


def _parse_korean_date(text: str, base_date: date) -> tuple[date, str]:
    # 1) Explicit YYYY-MM-DD or YYYY.MM.DD or YYYY/MM/DD
    m = re.search(r"(20\d{2})[-./]\s*(\d{1,2})[-./]\s*(\d{1,2})", text)
    if m:
        try:
            d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            return d, f"명시된 날짜({m.group(0)})"
        except ValueError:
            pass

    # 2) YYYY년 M월 D일
    m = re.search(r"(20\d{2})\s*년\s*(\d{1,2})\s*월\s*(\d{1,2})\s*일", text)
    if m:
        try:
            d = date(int(m.group(1)), int(m.group(2)), int(m.group(3)))
            return d, f"명시된 날짜({m.group(0)})"
        except ValueError:
            pass

    # 3) M월 D일
    m = re.search(r"(\d{1,2})\s*월\s*(\d{1,2})\s*일", text)
    if m:
        month, day_num = int(m.group(1)), int(m.group(2))
        year = base_date.year
        try:
            candidate = date(year, month, day_num)
            if candidate < base_date - timedelta(days=30):
                candidate = date(year + 1, month, day_num)
            return candidate, f"명시된 월·일({m.group(0)})"
        except ValueError:
            pass

    # 4) Relative Korean keywords
    if "글피" in text:
        return base_date + timedelta(days=3), "상대 표현('글피' → +3일)"
    if "모레" in text:
        return base_date + timedelta(days=2), "상대 표현('모레' → +2일)"
    if "내일" in text:
        return base_date + timedelta(days=1), "상대 표현('내일' → +1일)"
    if "오늘" in text:
        return base_date, "상대 표현('오늘')"

    # 5) N일 후 / N일 뒤
    m = re.search(r"(\d{1,2})\s*일\s*(?:후|뒤)", text)
    if m:
        delta = int(m.group(1))
        return base_date + timedelta(days=delta), f"상대 표현('{m.group(0)}')"

    # 5b) Standalone D일 (e.g. '24일 12시 예정') -> current month (or next month if already past)
    m = re.search(r"(?<!\d)(\d{1,2})\s*일(?!\s*(?:후|뒤|간|동안))", text)
    if m:
        day_num = int(m.group(1))
        if 1 <= day_num <= 31:
            year, month = base_date.year, base_date.month
            try:
                candidate = date(year, month, day_num)
                if candidate < base_date:
                    next_m = month + 1 if month < 12 else 1
                    next_y = year if month < 12 else year + 1
                    candidate = date(next_y, next_m, day_num)
                return candidate, f"명시된 일자('{m.group(0)}')"
            except ValueError:
                pass

    # 6) 다음주 X요일 / 이번주 X요일 / X요일
    m = re.search(r"(다음\s*주|이번\s*주)?\s*([월화수목금토일])요일", text)
    if m:
        prefix = re.sub(r"\s+", "", m.group(1) or "")
        target_wd = WEEKDAY_MAP[m.group(2)]
        cur_wd = base_date.weekday()
        if prefix == "다음주":
            days_until_next_mon = 7 - cur_wd
            target_d = base_date + timedelta(days=days_until_next_mon + target_wd)
        else:
            diff = (target_wd - cur_wd) % 7
            if diff == 0 and prefix != "이번주":
                diff = 7
            target_d = base_date + timedelta(days=diff)
        return target_d, f"요일 표현('{m.group(0).strip()}')"

    return base_date, "날짜 미지정(오늘 날짜 기본 적용)"


def _parse_korean_time(text: str) -> tuple[str, str]:
    # 1) 오전/오후/저녁/밤/새벽 + H시 (M분 | 반)
    m = re.search(
        r"(오전|오후|저녁|밤|새벽|낮)?\s*(\d{1,2})\s*시(?:\s*(\d{1,2})\s*분|\s*(반))?",
        text,
    )
    if m:
        meridiem = m.group(1) or ""
        hour = int(m.group(2))
        minute = 30 if m.group(4) else (int(m.group(3)) if m.group(3) else 0)
        if meridiem in ("오후", "저녁", "밤", "낮") and 1 <= hour <= 11:
            hour += 12
        elif meridiem == "오전" and hour == 12:
            hour = 0
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return f"{hour:02d}:{minute:02d}", f"시각 표현('{m.group(0).strip()}')"

    # 2) HH:MM (24-hour or with 오전/오후)
    m = re.search(r"(오전|오후|저녁|밤)?\s*(\d{1,2}):(\d{2})", text)
    if m:
        meridiem = m.group(1) or ""
        hour = int(m.group(2))
        minute = int(m.group(3))
        if meridiem in ("오후", "저녁", "밤") and 1 <= hour <= 11:
            hour += 12
        if 0 <= hour <= 23 and 0 <= minute <= 59:
            return f"{hour:02d}:{minute:02d}", f"시각 표현('{m.group(0).strip()}')"

    # 3) Coarse time-of-day hints
    if "아침" in text or "오전" in text:
        return "09:00", "시간대 표현('오전/아침' → 09:00)"
    if "점심" in text or "정오" in text:
        return "12:00", "시간대 표현('점심/정오' → 12:00)"
    if "오후" in text:
        return "14:00", "시간대 표현('오후' → 14:00)"
    if "저녁" in text:
        return "18:30", "시간대 표현('저녁' → 18:30)"
    if "밤" in text:
        return "21:00", "시간대 표현('밤' → 21:00)"

    return "09:00", "시각 미지정(09:00 기본 적용)"


def _infer_status_from_text(text: str) -> tuple[str, str]:
    if any(
        kw in text
        for kw in (
            "미완료 종료",
            "미완료종료",
            "미완료로 종료",
            "미완료 상태",
            "못 끝내고 종료",
            "완료 못",
            "중단 종료",
            "취소 종료",
        )
    ):
        return "미완료종료", "메모 내 미완료 종료 표현 감지"

    if any(
        kw in text
        for kw in (
            "지연중",
            "지연 중",
            "지연되",
            "지연됨",
            "기한 초과",
            "마감 지남",
            "밀렸",
            "늦어졌",
        )
    ):
        return "지연중", "메모 내 지연 표현 감지"

    if any(
        kw in text
        for kw in (
            "진행중",
            "진행 중",
            "작업 중",
            "작업중",
            "작성 중",
            "작성중",
            "개발 중",
            "개발중",
            "검토 중",
            "검토중",
            "처리 중",
            "하고 있",
            "진행하고",
            "진행 하",
        )
    ):
        return "진행중", "메모 내 현재 진행 표현 감지"

    if any(
        kw in text
        for kw in (
            "시작예정",
            "시작 예정",
            "예정",
            "미팅",
            "회의",
            "약속",
            "발표",
            "면접",
            "출발",
            "방문",
            "예약",
            "참석",
            "세미나",
            "착수",
        )
    ):
        return "시작예정", "메모 내 예정·일정 표현 감지"

    return "시작전", "아직 착수 전 할일로 분류"


def _extract_todo_title(text: str) -> str:
    cleaned = re.sub(r"\s+", " ", text).strip()
    # Remove leading date/time phrases cleanly for a crisp task title
    stripped = re.sub(
        r"^(?:20\d{2}[-./년]\s*\d{1,2}[-./월]\s*\d{1,2}일?|\d{1,2}\s*월\s*\d{1,2}\s*일|오늘|내일|모레|글피|(?:다음\s*주|이번\s*주)?\s*[월화수목금토일]요일)\s*",
        "",
        cleaned,
    )
    stripped = re.sub(
        r"^(?:(?:오전|오후|저녁|밤|새벽|낮)\s*)?(?:\d{1,2}\s*시(?:\s*\d{1,2}\s*분|\s*반)?|\d{1,2}:\d{2})(?:에|까지|부터)?\s*",
        "",
        stripped,
    )
    stripped = re.sub(r"^(?:에|까지|부터)\s*", "", stripped).strip()
    candidate = stripped if len(stripped) >= 3 else cleaned
    # Take first sentence / clause up to 60 chars
    first_clause = re.split(r"[.\n!?]", candidate)[0].strip()
    return (first_clause or candidate)[:60]


def _validate_date_str(raw: Optional[str], fallback: str) -> str:
    val = str(raw or "").strip()
    if re.fullmatch(r"20\d{2}-\d{2}-\d{2}", val):
        try:
            date.fromisoformat(val)
            return val
        except ValueError:
            pass
    return fallback


def _validate_time_str(raw: Optional[str], fallback: str) -> str:
    val = str(raw or "").strip()
    m = re.fullmatch(r"(\d{1,2}):(\d{2})", val)
    if m:
        hh, mm = int(m.group(1)), int(m.group(2))
        if 0 <= hh <= 23 and 0 <= mm <= 59:
            return f"{hh:02d}:{mm:02d}"
    return fallback


def _fallback_analyze_memo(
    memo_text: str,
    now_kst: datetime,
    provider: str,
    model: str,
) -> dict[str, Any]:
    parsed_date, date_reason = _parse_korean_date(memo_text, now_kst.date())
    parsed_time, time_reason = _parse_korean_time(memo_text)
    status, status_reason = _infer_status_from_text(memo_text)
    todo_title = _extract_todo_title(memo_text)

    # If target date/time is already in the past and not closed as 미완료종료, automatically flag as 지연중
    now_date_str = now_kst.strftime("%Y-%m-%d")
    now_time_str = now_kst.strftime("%H:%M")
    target_date_str = parsed_date.isoformat()
    if status in ("시작전", "진행중", "시작예정") and (target_date_str, parsed_time) < (
        now_date_str,
        now_time_str,
    ):
        status = "지연중"
        status_reason = f"목표 시각({target_date_str} {parsed_time})이 현재 시각을 경과하여 지연중으로 자동 분류"

    wd = WEEKDAY_KO[parsed_date.weekday()]
    todo_summary = f"{target_date_str}({wd}) {parsed_time} 목표 · [{status}] {todo_title}"
    analysis_detail = (
        f"• 목표 시각 분석: {target_date_str} ({wd}요일) {parsed_time}\n"
        f"  - 날짜 판별 근거: {date_reason}\n"
        f"  - 시각 판별 근거: {time_reason}\n"
        f"• 진행 사항 판별: {status} ({status_reason})\n"
        f"• 핵심 할일: {todo_title}\n"
        f"• 원문 메모: {memo_text.strip()}"
    )
    return {
        "target_date": target_date_str,
        "target_time": parsed_time,
        "status": status,
        "todo_title": todo_title,
        "todo_summary": todo_summary,
        "analysis_detail": analysis_detail,
        "provider": provider,
        "model": model,
    }


async def analyze_memo_with_llm(
    memo_text: str,
    now_kst: Optional[datetime] = None,
) -> dict[str, Any]:
    """Analyze a free-form schedule memo using the user's active LLM into target time, status, and todo."""
    now = (now_kst or current_kst_now()).astimezone(KST)
    client = get_openai_client()
    settings = get_settings()
    target_model = resolve_scheduler_model(client)

    fallback = _fallback_analyze_memo(
        memo_text=memo_text,
        now_kst=now,
        provider=client.provider,
        model=target_model,
    )

    if settings.OPENAI_MOCK_MODE:
        return fallback

    wd = WEEKDAY_KO[now.weekday()]
    upcoming_lines = ", ".join(
        f"{(now.date() + timedelta(days=offset)).strftime('%Y-%m-%d')}({WEEKDAY_KO[(now.date() + timedelta(days=offset)).weekday()]})"
        for offset in range(14)
    )
    system_prompt = (
        "당신은 한국어 일정 메모 분석 및 스케줄러 등록 전문 AI 비서입니다.\n"
        f"현재 기준 시각(KST): {now.strftime('%Y-%m-%d')} ({wd}요일) {now.strftime('%H:%M')}\n"
        f"향후 14일 달력 참조표(반드시 이 표의 날짜와 요일을 그대로 사용하세요): {upcoming_lines}\n"
        "사용자의 메모를 분석하여 반드시 아래 JSON 객체 하나만 출력하세요 (코드블록·마크다운·추가 설명 금지):\n"
        "{\n"
        '  "target_date": "YYYY-MM-DD",\n'
        '  "target_time": "HH:MM",\n'
        '  "status": "시작전" | "진행중" | "시작예정" | "지연중" | "미완료종료",\n'
        '  "todo_title": "할일 핵심 제목 (50자 이내)",\n'
        '  "todo_summary": "일정 핵심 요약 (1~2문장)",\n'
        '  "analysis_detail": "목표 시각 해석 근거, 진행 상태 판단 이유, 실행 체크리스트를 포함한 상세 분석",\n'
        '  "place_query": "메모에 상점·식당·병원·미용실 등 방문할 실제 매장·장소명이 있으면 상호명(및 지점명/지역명)만 추출 (예: 정초손만두 인계본점). \'예약\', \'방문\', \'식사\', \'예정\' 등 비(非)상호명 단어는 반드시 제외하고, 없으면 빈 문자열"\n'
        "}\n"
        "규칙:\n"
        "1. '내일', '모레', '다음주 수요일' 등 상대 날짜는 현재 기준 시각(KST)으로 정확히 계산하세요.\n"
        "2. status는 반드시 '시작전', '진행중', '시작예정', '지연중', '미완료종료' 중 하나만 선택하세요.\n"
        "   - 완료하지 못한 채 종료·중단된 일이면 '미완료종료'\n"
        "   - 목표 시각이 이미 지났거나 지연·연기 중이면 '지연중'\n"
        "   - 이미 진행·작업·작성 중인 일이면 '진행중'\n"
        "   - 회의·미팅·예약·착수 예정 일정이면 '시작예정'\n"
        "   - 아직 착수하지 않은 준비/할일이면 '시작전'\n"
        "3. target_time은 24시간 형식 HH:MM (예: 14:30)으로 작성하세요.\n"
        "4. place_query(상호명) 추출 시에는 '예약', '예약완료', '예약확인', '예정', '방문', '식사', '점심', '저녁', '회식', '모임', '미팅', '약속', '검진', '진료', '픽업', '포장', '문의', '확인', '변경', '취소', 날짜·시간 표현 및 조사처럼 상호명과 무관한 단어는 반드시 제외하고 순수 상호명·지점명만 남기세요."
    )

    try:
        raw = await client.chat_completion(
            model=target_model,
            messages=[
                {"role": "system", "content": system_prompt},
                {"role": "user", "content": f"분석할 일정 메모:\n{memo_text.strip()}"},
            ],
            temperature=0.2,
        )
        cleaned = (raw or "").strip()
        match = re.search(r"\{[\s\S]*\}", cleaned)
        if not match:
            return fallback
        parsed = json.loads(match.group(0))
        if not isinstance(parsed, dict):
            return fallback

        target_date = _validate_date_str(parsed.get("target_date"), fallback["target_date"])
        # If the memo explicitly mentions a date or Korean weekday (e.g. '금요일', '내일', '다음주 수요일', '12월 20일'),
        # verify against deterministic KST calendar parsing so LLM weekday arithmetic mistakes never shift the day.
        parsed_det_date, det_reason = _parse_korean_date(memo_text, now.date())
        if not det_reason.startswith("날짜 미지정"):
            try:
                llm_date_obj = date.fromisoformat(target_date)
                wd_match = re.search(r"(다음\s*주|이번\s*주)?\s*([월화수목금토일])요일", memo_text)
                if wd_match:
                    expected_wd = WEEKDAY_MAP[wd_match.group(2)]
                    if llm_date_obj.weekday() != expected_wd:
                        target_date = parsed_det_date.isoformat()
                elif det_reason.startswith(("명시된 날짜", "명시된 월·일", "상대 표현")):
                    target_date = parsed_det_date.isoformat()
            except ValueError:
                target_date = parsed_det_date.isoformat()
        target_time = _validate_time_str(parsed.get("target_time"), fallback["target_time"])
        status = normalize_status(parsed.get("status"), allow_done=False)
        todo_title = str(parsed.get("todo_title") or "").strip()[:200] or fallback["todo_title"]
        todo_summary = str(parsed.get("todo_summary") or "").strip() or fallback["todo_summary"]
        analysis_detail = (
            str(parsed.get("analysis_detail") or "").strip() or fallback["analysis_detail"]
        )
        place_query = str(parsed.get("place_query") or "").strip()[:80]
        return {
            "target_date": target_date,
            "target_time": target_time,
            "status": status,
            "todo_title": todo_title,
            "todo_summary": todo_summary,
            "analysis_detail": analysis_detail,
            "place_query": place_query,
            "provider": client.provider,
            "model": target_model,
        }
    except Exception:
        return fallback
