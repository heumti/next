"""쉼 포인트와 화분 장식 규칙 (설계서 §17). DB를 모르는 순수한 표·계산만 둔다 (저장은 decor_db.py).

포인트는 '받은 기록'을 따로 두지 않고, 이미 있는 기록(물 기록 → 도달 단계, 도감 → 뱃지)에서 계산한다.
그래서 같은 단계로 두 번 받는 일이 구조상 없고, 이 기능 전에 키운 화분도 자동으로 소급된다.
"""

import math
from dataclasses import dataclass

from . import garden as g

# 단계 번호(garden.STAGES 순서) → 그 단계에 처음 닿을 때 받는 포인트. 화분 하나에 모두 60.
# 줄기·꽃몽우리는 비워 둔다: 받는 때가 너무 잦으면 하나하나의 기쁨이 줄어서다.
STAGE_POINTS: dict[int, int] = {1: 5, 2: 10, 5: 15, 6: 30}
FLOWER_BADGE_POINTS = 20  # 새 꽃을 처음 도감에 담을 때 (같은 꽃 두 번째는 뱃지가 없으니 포인트도 없다)
GRAND_BADGE_POINTS = 100  # 무작위 씨앗 10종을 모두 모았을 때

# 장식 모양 종류. 처음(§17-2)에는 "자리마다 하나"라는 개수 규칙이었지만, §17-11부터는 그림 크기·회전 중심·
# 처음 놓일 곳을 정하는 데만 쓴다 (하늘 장식도 땅에 놓을 수 있다).
KINDS: tuple[str, ...] = ("soil", "ground", "air")
KIND_NAMES = {"soil": "흙 위", "ground": "화분 옆", "air": "위쪽 하늘"}

# §17-11: 한 화분에 함께 놓는 장식 수, 같은 장식을 가질 수 있는 수.
# 같은 장식을 6개보다 많이 가져도 한 번에 6개까지만 놓을 수 있어 포인트만 버리게 되므로 같은 수로 막는다.
MAX_PLACED = 6
MAX_PER_DECOR = 6
# 같은 모양이 이미 놓여 있으면 새로 놓는 장식을 이만큼씩 옆으로 비켜 놓는다 (겹쳐 하나처럼 보이지 않게).
STAGGER_STEP = 14


@dataclass(frozen=True)
class Decor:
    id: str
    name: str
    kind: str  # 모양 종류 (KINDS 중 하나)
    price: int
    theme: str = ""  # 교환소에서 따로 묶어 보여 줄 주제. 비어 있으면 모양 종류별 칸에 나온다 (§19)


DECORS: tuple[Decor, ...] = (
    Decor("pebbles", "조약돌", "soil", 30),
    Decor("mushroom", "빨간 버섯", "soil", 50),
    Decor("ladybug", "무당벌레", "soil", 60),
    Decor("sign", "꼬마 팻말", "soil", 80),
    Decor("snail", "달팽이", "ground", 70),
    Decor("can", "꼬마 물뿌리개", "ground", 100),
    Decor("lantern", "작은 랜턴", "ground", 150),
    Decor("cat", "고양이 인형", "ground", 200),
    Decor("bee", "꿀벌", "air", 60),
    Decor("butterfly", "나비", "air", 90),
    Decor("star", "반짝 별", "air", 120),
    Decor("rainbow", "작은 무지개", "air", 250),
    # 크리스마스 (§19): 화분 하나를 다 키우면(60P) 대부분 바로 바꿀 수 있게 값을 낮게 잡았다. 철이 지나도 없어지지 않는다.
    Decor("gift", "선물 상자", "soil", 30, "christmas"),
    Decor("bell", "은종", "air", 50, "christmas"),
    Decor("snowman", "눈사람", "ground", 60, "christmas"),
    Decor("xmas_tree", "크리스마스 트리", "ground", 100, "christmas"),
)
DECOR_BY_ID: dict[str, Decor] = {d.id: d for d in DECORS}
DECOR_IDS: tuple[str, ...] = tuple(DECOR_BY_ID)


# ---------- 장식 자유 배치 (§17-9) ----------
# 좌표는 화분 그림과 같은 칸(가로 120 × 세로 150). (x, y)는 장식의 기준점(바닥 가운데, 하늘 장식은 가운데)이다.
CANVAS_W, CANVAS_H = 120, 150
# 자리마다 기준점이 갈 수 있는 범위 (x 최소, x 최대, y 최소, y 최대).
# 장식 그림이 기준점에서 뻗는 크기만큼 안쪽으로 줄여, 어디에 놓아도 그림 밖으로 잘리지 않게 한다.
# 화면(DecorArt.jsx의 POS_BOUNDS)도 같은 값으로 끌기를 막지만, 저장할 때는 여기 값으로 다시 맞춘다.
POS_BOUNDS: dict[str, tuple[int, int, int, int]] = {
    "soil": (10, 110, 19, 148),
    "ground": (13, 106, 26, 148),
    "air": (15, 105, 12, 140),
}


# 처음 놓았을 때의 기준점 (화면 DecorArt.jsx의 ANCHOR와 같은 값). 돌린 뒤 잘리는지 볼 때 쓴다.
DEFAULT_POS: dict[str, tuple[int, int]] = {"soil": (44, 104), "ground": (106, 148), "air": (17, 60)}

# ---------- 좌우 반전과 자유 회전 (§17-10) ----------
# 회전 중심 = 장식 그림 상자의 가운데 (기준점에서 떨어진 정도). 화면 DecorArt.jsx의 PIVOT과 같은 값.
PIVOT: dict[str, tuple[float, float]] = {"soil": (0.0, -8.5), "ground": (0.5, -12.0), "air": (0.5, -1.0)}
# 어느 각도로 돌려도 장식 그림이 들어가는 원의 반지름 (상자 대각선의 절반을 올림).
TURN_RADIUS: dict[str, int] = {"soil": 15, "ground": 20, "air": 18}


def bounds_for(kind: str, angle: int = 0) -> tuple[int, int, int, int]:
    """기준점이 갈 수 있는 범위. 돌리면 장식이 차지하는 칸이 바뀌므로, 각도가 있으면
    '회전 원'이 그림 안에 들어가는 범위를 쓴다 (각도마다 다르게 계산하지 않아 규칙이 단순하다)."""
    if angle % 360 == 0:
        return POS_BOUNDS[kind]
    cx, cy = PIVOT[kind]
    r = TURN_RADIUS[kind]
    return (math.ceil(r - cx), math.floor(CANVAS_W - r - cx), math.ceil(r - cy), math.floor(CANVAS_H - r - cy))


def clamp_pos(kind: str, x: int, y: int, angle: int = 0) -> tuple[int, int]:
    """범위 밖으로 끌어 놓은 값을 가장 가까운 범위 안 좌표로 맞춘다 (거절하지 않고 맞춰 주는 편이 쓰기 편하다)."""
    x_min, x_max, y_min, y_max = bounds_for(kind, angle)
    return min(max(x, x_min), x_max), min(max(y, y_min), y_max)


def start_pos(kind: str, same_kind_placed: int, angle: int = 0) -> tuple[int, int]:
    """처음 놓일 곳 (§17-11). 같은 모양이 이미 n개 놓여 있으면 기본 위치에서 그림 가운데 쪽으로 14칸 × n 비켜 놓는다.
    기본 위치가 그림 오른쪽에 있으면(화분 옆) 왼쪽으로, 왼쪽에 있으면 오른쪽으로 비킨다."""
    x, y = DEFAULT_POS[kind]
    step = STAGGER_STEP if x < CANVAS_W / 2 else -STAGGER_STEP
    return clamp_pos(kind, x + step * same_kind_placed, y, angle)


def stage_points(stage_index: int) -> int:
    """그 단계까지 오는 동안 받은 포인트 합 (예: 새싹이면 발아 5 + 새싹 10 = 15)."""
    return sum(p for idx, p in STAGE_POINTS.items() if idx <= stage_index)


def badge_points(badges: list[g.Badge]) -> int:
    return sum(GRAND_BADGE_POINTS if b.kind == "grand" else FLOWER_BADGE_POINTS for b in badges)


def earned_points(pot_drops: list[int], badges: list[g.Badge]) -> int:
    """받은 포인트 = 화분마다 닿은 단계의 포인트 + 뱃지 포인트. pot_drops: 그 사람의 모든 화분의 방울 수."""
    return sum(stage_points(g.stage_of(min(d, g.BLOOM_DROPS)).index) for d in pot_drops) + badge_points(badges)
