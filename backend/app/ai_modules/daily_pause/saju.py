"""사주 일주·시주와 오행 관계 계산. 산술만으로 계산되므로 만세력 라이브러리가 필요 없다.

용어
- 60갑자: 천간(甲~癸, 10개)과 지지(子~亥, 12개)를 차례로 짝지은 60개의 이름. 날마다 하나씩 돌아간다.
- 일주(日柱): 태어난 날의 60갑자. 그 앞 글자(일간)를 '나 자신'으로 본다.
- 시주(時柱): 태어난 시각(2시간 단위)의 60갑자.
- 오행: 목·화·토·금·수. 서로 살려 주는(상생) 관계와 누르는(상극) 관계가 있다.
"""

from dataclasses import dataclass
from datetime import date

STEMS_HANJA = "甲乙丙丁戊己庚辛壬癸"
STEMS_HANGUL = "갑을병정무기경신임계"
BRANCHES_HANJA = "子丑寅卯辰巳午未申酉戌亥"
BRANCHES_HANGUL = "자축인묘진사오미신유술해"

# 천간 순서대로 2개씩 같은 오행이고, 양·음이 번갈아 나온다.
STEM_ELEMENTS = ("목", "목", "화", "화", "토", "토", "금", "금", "수", "수")
ELEMENT_LABEL = {"목": "목(나무)", "화": "화(불)", "토": "토(흙)", "금": "금(쇠)", "수": "수(물)"}

# 일간(나)의 이미지와 성향 키워드. 재미용 해설이라 전통 해석 중 긍정적인 면만 골랐다.
STEM_PROFILE = (
    ("곧게 자라는 큰 나무", ("추진력", "곧은 성품", "성장 지향")),
    ("어디서든 뻗어 가는 풀과 덩굴", ("유연함", "적응력", "끈기")),
    ("세상을 비추는 태양", ("밝음", "솔직함", "열정")),
    ("어둠을 밝히는 촛불", ("섬세함", "따뜻함", "집중력")),
    ("든든한 큰 산", ("믿음직함", "포용력", "안정감")),
    ("작물을 기르는 밭", ("세심함", "돌봄", "현실 감각")),
    ("단단한 바위와 쇠", ("결단력", "의리", "원칙")),
    ("빛나는 보석", ("섬세한 감각", "깔끔함", "자존감")),
    ("넓게 흐르는 큰 물", ("넓은 시야", "지혜", "자유로움")),
    ("땅을 적시는 비와 이슬", ("차분함", "직관", "배려")),
)

# 상생: 목→화→토→금→수→목 (앞이 뒤를 살린다)
_GENERATES = {"목": "화", "화": "토", "토": "금", "금": "수", "수": "목"}
# 상극: 목→토, 토→수, 수→화, 화→금, 금→목 (앞이 뒤를 누른다)
_OVERCOMES = {"목": "토", "토": "수", "수": "화", "화": "금", "금": "목"}


@dataclass(frozen=True)
class Pillar:
    index: int  # 0~59, 0 = 甲子

    @property
    def stem(self) -> int:
        return self.index % 10

    @property
    def branch(self) -> int:
        return self.index % 12

    @property
    def hanja(self) -> str:
        return STEMS_HANJA[self.stem] + BRANCHES_HANJA[self.branch]

    @property
    def hangul(self) -> str:
        return STEMS_HANGUL[self.stem] + BRANCHES_HANGUL[self.branch]

    @property
    def element(self) -> str:
        return STEM_ELEMENTS[self.stem]

    @property
    def yin_yang(self) -> str:
        return "양" if self.stem % 2 == 0 else "음"


def day_pillar(d: date) -> Pillar:
    """날짜의 일주.

    율리우스 적일(JDN, 날짜에 매긴 일련번호)로 계산하면 (JDN - 11) % 60 이 60갑자 번호다.
    파이썬의 toordinal()은 서기 1년 1월 1일을 1로 세므로 JDN = toordinal() + 1721425,
    정리하면 (toordinal() + 14) % 60. 검산: 2000-01-01 → 54(戊午), 1900-01-01 → 10(甲戌).
    하루의 시작은 자정(00시)으로 본다.
    """
    return Pillar((d.toordinal() + 14) % 60)


def hour_pillar(day: Pillar, hour: int) -> Pillar:
    """태어난 시각(0~23)의 시주.

    지지: 23~01시 子, 01~03시 丑 … 2시간씩. 23시는 그날의 子시(야자시)로 본다.
    천간: 일간에 따라 子시의 천간이 정해진다(甲·己일 → 甲子시, 乙·庚일 → 丙子시 …),
    즉 (일간 % 5) * 2 에서 시작해 한 칸씩 나아간다.
    """
    branch = ((hour + 1) // 2) % 12
    stem = (day.stem % 5 * 2 + branch) % 10
    # 천간과 지지가 정해지면 60갑자 번호는 하나뿐이다: 번호 % 10 == stem, 번호 % 12 == branch
    index = next(i for i in range(60) if i % 10 == stem and i % 12 == branch)
    return Pillar(index)


def hour_range(branch: int) -> str:
    start = (branch * 2 - 1) % 24
    return f"{start:02d}~{(start + 2) % 24:02d}시"


@dataclass(frozen=True)
class Relation:
    key: str
    label: str
    description: str
    band: tuple[int, int]  # 총운 100점 구간 (§16). 이 안에서 날짜마다 세분화하고, 나머지 세 점수는 씨앗으로 뽑는다.


# 사용자에게 보이는 이름은 부드럽게 바꿨다 (상극을 '부딪힘·눌림'이라 쓰면 불안감을 줄 수 있어서).
_RELATIONS = {
    # 구간은 서로 조금씩 겹친다: 관계가 같아도 날마다 점수가 달라지고, 관계 순서(도움 > 같음 > 이끎 > 나눔 > 쉼)는 평균으로 지켜진다.
    "same": Relation("same", "같은 기운의 날", "오늘의 기운이 나와 같아 편안하게 내 속도대로 가기 좋아요.", (70, 90)),
    "supported": Relation("supported", "도움을 받는 날", "오늘의 기운이 나를 살려 주는 날이에요.", (84, 100)),
    "giving": Relation("giving", "기운을 나누는 날", "내 기운을 주변에 나눠 주는 날이라 조금 쉽게 지칠 수 있어요.", (50, 72)),
    "leading": Relation("leading", "내가 이끄는 날", "내가 흐름을 이끌 수 있는 날이에요. 다만 힘을 너무 주지는 마세요.", (66, 86)),
    "resting": Relation("resting", "쉬어 가는 날", "바깥의 기운이 센 날이라 무리하지 않고 쉬어 가면 좋아요.", (30, 56)),
}


def relation(mine: str, today: str) -> Relation:
    if mine == today:
        return _RELATIONS["same"]
    if _GENERATES[today] == mine:
        return _RELATIONS["supported"]
    if _GENERATES[mine] == today:
        return _RELATIONS["giving"]
    if _OVERCOMES[mine] == today:
        return _RELATIONS["leading"]
    return _RELATIONS["resting"]  # 남은 경우: 오늘의 기운이 나를 누른다
