"""기간 단위 AI 문장 저장소 (서버 메모리).

왜 필요한가
- 점수는 같은 날 같은 입력이면 늘 같은데, AI 글은 부를 때마다 달라져 "같은 날 같은 운세" 원칙이 깨졌다.
- 실제 점검에서 짧은 시간에 몰아 부르면 제공자가 403으로 거절했다. 같은 글을 다시 쓰면 호출 수가 줄어든다.

무엇을 기준으로 저장하나
- (기간 시작일, 모드, 별자리 키 또는 일주·시주 번호). 생년월일 자체는 저장하지 않는다.
  - 일간은 시작일 = 그날. 주간·월간은 모드에 기간과 이번(0)·다음(1)을 붙여(zodiac:week:0) 월요일·1일을 시작일로 쓴다.
    같은 주라도 미리 볼 때는 "다음 주", 그 주가 되면 "이번 주"라고 써야 해서 글을 따로 둔다.
- AI가 성공한 글만 저장한다. 실패해서 기본 문장을 쓴 경우는 저장하지 않아, 다음 요청에서 다시 AI를 시도한다.

언제 지우나
- 글마다 "기간이 끝나는 날"을 함께 적어 두고, 오늘이 그날을 지나면 지운다.
  예전처럼 날짜가 바뀔 때 전부 지우면 주간·월간 글이 매일 바뀌어 버리기 때문이다 (설계서 §14-4).

한계
- 서버를 다시 켜면 비워지고, 서버가 여러 대(여러 프로세스)면 각자 따로 가진다. 재미용 콘텐츠라 이 정도로 충분하다.
- 키는 별자리 12개 + 일주·시주 조합(60×13)에 기간 5가지(오늘·이번/다음 주·이번/다음 달)를 곱한 정도라 메모리 걱정은 없다.
"""

_store: dict[tuple[str, str, str], tuple[str, str]] = {}  # 키 → (끝나는 날, 글)


def get(start: str, mode: str, key: str) -> str | None:
    item = _store.get((start, mode, key))
    return item[1] if item else None


def put(start: str, mode: str, key: str, message: str, end: str | None = None, today: str | None = None) -> None:
    """end를 생략하면 그날 하루짜리 글(일간). today를 생략하면 start를 오늘로 본다.

    ISO 날짜 문자열(YYYY-MM-DD)은 글자 순서와 날짜 순서가 같아서 문자열 그대로 비교해도 된다.
    """
    today = today or start
    for k in [k for k, (until, _) in _store.items() if until < today]:
        del _store[k]  # 기간이 끝난 글은 더 쓰지 않는다
    _store[(start, mode, key)] = (end or start, message)


def clear() -> None:
    """테스트용: 테스트끼리 저장된 글이 섞이지 않게 비운다."""
    _store.clear()
