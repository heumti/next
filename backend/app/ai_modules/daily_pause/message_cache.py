"""하루 단위 AI 문장 저장소 (서버 메모리).

왜 필요한가
- 점수는 같은 날 같은 입력이면 늘 같은데, AI 글은 부를 때마다 달라져 "같은 날 같은 운세" 원칙이 깨졌다.
- 실제 점검에서 짧은 시간에 몰아 부르면 제공자가 403으로 거절했다. 같은 글을 다시 쓰면 호출 수가 줄어든다.

무엇을 기준으로 저장하나
- (날짜, 모드, 별자리 키 또는 일주·시주 번호). 생년월일 자체는 저장하지 않는다.
- AI가 성공한 글만 저장한다. 실패해서 기본 문장을 쓴 경우는 저장하지 않아, 다음 요청에서 다시 AI를 시도한다.

한계
- 서버를 다시 켜면 비워지고, 서버가 여러 대(여러 프로세스)면 각자 따로 가진다. 재미용 콘텐츠라 이 정도로 충분하다.
- 날짜가 바뀌면 지난 날짜의 글은 모두 버린다. 하루에 생길 수 있는 키가 별자리 12개 + 일주·시주 조합(60×13)뿐이라 메모리 걱정은 없다.
"""

_store: dict[tuple[str, str, str], str] = {}
_current_day: str = ""


def get(day: str, mode: str, key: str) -> str | None:
    return _store.get((day, mode, key)) if day == _current_day else None


def put(day: str, mode: str, key: str, message: str) -> None:
    global _current_day
    if day != _current_day:
        _store.clear()  # 날짜가 바뀌면 어제 글은 더 쓰지 않는다
        _current_day = day
    _store[(day, mode, key)] = message


def clear() -> None:
    """테스트용: 테스트끼리 저장된 글이 섞이지 않게 비운다."""
    global _current_day
    _store.clear()
    _current_day = ""
