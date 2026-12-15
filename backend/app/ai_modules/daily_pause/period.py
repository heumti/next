"""운세 기간 계산: 오늘 · 주간(월~일) · 월간 (설계서 §14). AI·DB 없이 날짜와 숫자만 다룬다.

주간·월간 점수를 따로 뽑지 않고 '그 기간 각 날짜의 일간 점수'를 모아 만드는 이유:
주간 화면의 "수요일 4점"과 수요일에 본 "오늘 운세 4점"이 언제나 같아야 서로 믿을 수 있기 때문이다.
"""

import calendar
from dataclasses import dataclass
from datetime import date, timedelta
from typing import Literal

PeriodKind = Literal["day", "week", "month"]
WEEKDAYS = "월화수목금토일"  # date.weekday(): 월요일이 0
PICK_COUNT = {"week": 1, "month": 3}  # 힘내기 좋은 날·쉬어 가기 좋은 날을 몇 개씩 고르나


@dataclass(frozen=True)
class Period:
    kind: PeriodKind
    offset: int  # 0 이번, 1 다음
    start: date
    end: date

    @property
    def days(self) -> list[date]:
        return [self.start + timedelta(days=i) for i in range((self.end - self.start).days + 1)]

    @property
    def label(self) -> str:
        """화면·AI에 쓰는 이름: 이번 주, 다음 달 …"""
        if self.kind == "day":
            return "오늘"
        return ("이번" if self.offset == 0 else "다음") + (" 주" if self.kind == "week" else " 달")

    @property
    def seed(self) -> str:
        """기간 행운 항목을 뽑는 씨앗. 일간 행운(날짜 씨앗)과 겹치지 않게 앞에 종류를 붙인다."""
        if self.kind == "week":
            return f"week:{self.start.isoformat()}"
        if self.kind == "month":
            return f"month:{self.start:%Y-%m}"
        return self.start.isoformat()


def period_of(kind: PeriodKind, today: date, offset: int = 0) -> Period:
    if kind == "day":
        return Period("day", 0, today, today)
    if kind == "week":
        start = today - timedelta(days=today.weekday()) + timedelta(weeks=offset)
        return Period("week", offset, start, start + timedelta(days=6))
    # 다음 달이 해를 넘기면(12월 → 1월) 연도도 하나 올린다.
    month_index = today.year * 12 + (today.month - 1) + offset
    year, month = divmod(month_index, 12)
    month += 1
    return Period("month", offset, date(year, month, 1), date(year, month, calendar.monthrange(year, month)[1]))


def round_half_up(x: float) -> int:
    # 파이썬 round()는 3.5 → 4, 2.5 → 2처럼 짝수로 맞춰(은행가 반올림) 화면 설명과 어긋나므로 직접 반올림한다.
    return int(x + 0.5)


def average(values: list[int]) -> int:
    return round_half_up(sum(values) / len(values))


def pick_days(overall_by_day: list[tuple[date, int]], count: int) -> tuple[list[date], list[date]]:
    """총운이 높은 날(힘내기 좋은 날)과 낮은 날(쉬어 가기 좋은 날)을 count개씩. 동점이면 이른 날.

    쉬어 갈 날은 힘내기 좋은 날로 뽑힌 날을 빼고 고른다 (모든 날 점수가 같아도 서로 겹치지 않게).
    """
    best = [d for d, _ in sorted(overall_by_day, key=lambda x: (-x[1], x[0]))[:count]]
    rest = [d for d, _ in sorted((x for x in overall_by_day if x[0] not in best), key=lambda x: (x[1], x[0]))[:count]]
    return sorted(best), sorted(rest)


def day_label(d: date) -> str:
    """12월 3일(수)"""
    return f"{d.month}월 {d.day}일({WEEKDAYS[d.weekday()]})"
