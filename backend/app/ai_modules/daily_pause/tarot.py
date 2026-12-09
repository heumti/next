"""타로 카드 뽑기 규칙 (코드가 정한다, AI 없음). 설계서 §11-2.

핵심
- 씨앗 = 날짜 | "tarot" | 사용자 번호 | 주제. 같은 날 같은 사람이 같은 주제로 다시 눌러도 같은 카드가 나온다
  → "원하는 카드가 나올 때까지 다시 뽑기"를 막는다.
- 화면에 펼친 22장의 i번째 자리 = 섞인 덱의 i번째 카드 (설계서 §12-3). 사용자가 고른 자리 번호(picks)가 곧 결과 카드다.
  서버는 고르기 전에 덱 순서를 알려 주지 않으므로, 화면에서 미리 카드를 알 수 없다.
- 처음 고른 자리는 db.py에 하루 동안 잠가 두어 '원하는 카드가 나올 때까지 다시 고르기'를 막는다.
- 사용자 번호는 씨앗에만 쓰고 AI에게 보내지 않는다.
"""

import hashlib
from dataclasses import dataclass
from datetime import date

from .tarot_cards import CARDS, ONE_POSITION, POSITIONS, Card

SPREAD_SIZE = {"one": 1, "three": 3}


@dataclass(frozen=True)
class Drawn:
    card: Card
    reversed: bool
    position: str
    position_label: str


def _hash(*parts: str) -> bytes:
    return hashlib.sha256("|".join(parts).encode("utf-8")).digest()


def shuffled_deck(day: date, user_id: int, topic: str) -> list[tuple[Card, bool]]:
    """하루 단위로 섞은 덱 22장과 각 카드의 방향(역방향이면 True)."""
    seed = f"{day.isoformat()}|tarot|{user_id}|{topic}"
    # random.shuffle 대신 '카드마다 해시값을 매겨 정렬'한다: 서버를 다시 켜도, 서버가 여러 대여도 순서가 같다.
    order = sorted(CARDS, key=lambda c: _hash(seed, c.key))
    # 역방향은 약 1/3: 기분 환기용이라 무거운 해석 비율을 낮춘다.
    return [(c, _hash(seed, c.key, "reversed")[0] % 3 == 0) for c in order]


DECK_SIZE = len(CARDS)


def draw(day: date, user_id: int, topic: str, spread: str, picks: list[int]) -> list[Drawn]:
    """고른 자리 번호(고른 순서대로)를 카드로 바꾼다. 세 장이면 고른 순서가 지금·조언·흐름이 된다."""
    if len(picks) != SPREAD_SIZE[spread] or len(set(picks)) != len(picks):
        raise ValueError("picks 개수나 중복이 맞지 않습니다.")  # 스키마가 먼저 막으므로 실제로는 오지 않는다
    deck = shuffled_deck(day, user_id, topic)
    slots = [ONE_POSITION] if spread == "one" else list(POSITIONS)
    return [Drawn(*deck[p], key, label) for p, (key, label) in zip(picks, slots)]


def cache_key(topic: str, spread: str, drawn: list[Drawn]) -> str:
    """AI 문장 저장 키. 사용자 정보 없이 '주제·방식·카드와 방향'만 쓴다 (같은 조합이면 같은 글을 다시 씀)."""
    cards = ",".join(f"{d.card.key}{'-r' if d.reversed else ''}" for d in drawn)
    return f"{topic}-{spread}-{cards}"
