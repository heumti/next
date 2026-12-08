"""'오늘'의 기준. 서버가 어느 나라에 있든 한국 날짜로 운세를 정한다."""

from datetime import date, datetime, timedelta, timezone

# 한국은 서머타임이 없어 +9시간 고정으로 충분하다.
# (zoneinfo의 "Asia/Seoul"은 Windows에서 tzdata 패키지가 없으면 실패하므로 쓰지 않는다)
KST = timezone(timedelta(hours=9))


def today_kst() -> date:
    return datetime.now(KST).date()
