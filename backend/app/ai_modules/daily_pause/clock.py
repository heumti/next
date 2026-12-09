"""'오늘'의 기준. 서버가 어느 나라에 있든 한국 날짜로 운세를 정한다."""

from datetime import date, datetime, timedelta, timezone

# 한국은 서머타임이 없어 +9시간 고정으로 충분하다.
# (zoneinfo의 "Asia/Seoul"은 Windows에서 tzdata 패키지가 없으면 실패하므로 쓰지 않는다)
KST = timezone(timedelta(hours=9))


def today_kst() -> date:
    return datetime.now(KST).date()


def now_kst() -> datetime:
    """쉼 화분의 '3분 뒤에 다시'처럼 시각이 필요한 곳에서 쓴다. 테스트는 이 함수를 바꿔 시간을 돌린다."""
    return datetime.now(KST)
