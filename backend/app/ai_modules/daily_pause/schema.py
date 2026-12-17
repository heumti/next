"""입출력 형식(스키마). 라우터가 요청을 DailyPauseRequest로 검사해 틀리면 422를 돌려준다."""

from datetime import date
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, computed_field, model_validator

from .clock import today_kst
from .grades import overall_grade
from .decor import DECOR_BY_ID, DECOR_IDS, SLOTS
from .garden import CHOSEN_IDS, FLOWERS, MISSION_IDS, POT_STYLE_IDS
from .tarot import DECK_SIZE, SPREAD_SIZE
from .work_style_questions import QUESTIONS, TEST_ID


# ---------- 요청 ----------
PeriodKind = Literal["day", "week", "month"]


class PeriodFields(BaseModel):
    """운세 기간 3단계(설계서 §14). 두 칸을 보내지 않으면 지금까지처럼 '오늘' 운세다."""

    period: PeriodKind = "day"
    # 0 이번, 1 다음. 지난 기간은 열지 않기로 합의해 0·1만 받는다.
    offset: int = Field(default=0, ge=0, le=1)

    @model_validator(mode="after")
    def _day_has_no_next(self):
        if self.period == "day" and self.offset:
            raise ValueError("오늘 운세에는 '다음'이 없습니다.")
        return self


class ZodiacRequest(PeriodFields):
    mode: Literal["zodiac"]
    birth_month: int = Field(ge=1, le=12)
    birth_day: int = Field(ge=1, le=31)

    @model_validator(mode="after")
    def _real_date(self):
        # 4/31, 2/30 같은 없는 날짜를 막는다. 윤년인 2000년으로 확인해 2/29는 허용한다.
        try:
            date(2000, self.birth_month, self.birth_day)
        except ValueError as exc:
            raise ValueError("존재하지 않는 날짜입니다.") from exc
        return self


class SajuRequest(PeriodFields):
    mode: Literal["saju"]
    birth_date: date
    # 시각을 모르는 사람이 많아 선택 입력. 없으면 시주를 계산하지 않는다.
    birth_hour: Optional[int] = Field(default=None, ge=0, le=23)

    @model_validator(mode="after")
    def _date_range(self):
        if not date(1900, 1, 1) <= self.birth_date <= today_kst():
            raise ValueError("생년월일은 1900-01-01부터 오늘까지만 입력할 수 있습니다.")
        return self


# 요청 하나에 기능이 여러 개라 mode 값으로 어느 모델로 검사할지 고른다(discriminated union).
# RootModel을 쓰는 이유: 라우터는 request_model.model_validate(payload) 한 번만 부르므로,
# 모드가 여러 개여도 "모델 하나"로 감싸 두어야 하기 때문.
class TestListRequest(BaseModel):
    mode: Literal["test_list"]


class TestSubmitRequest(BaseModel):
    mode: Literal["test_submit"]
    test_id: Literal[TEST_ID]  # type: ignore[valid-type]  # 지금은 테스트가 하나뿐
    # 5단계 척도 답 40개. 값은 A쪽이 +2, B쪽이 -2. 개수와 범위가 틀리면 라우터가 422로 막는다.
    answers: list[Annotated[int, Field(ge=-2, le=2)]] = Field(
        min_length=len(QUESTIONS), max_length=len(QUESTIONS)
    )


TarotSpread = Literal["one", "three"]  # 한 장 / 세 장(지금·조언·흐름)
TarotTopic = Literal["today", "work", "relation"]


class TarotTodayRequest(BaseModel):
    """오늘 이미 뽑았는지 묻기. 뽑았으면 섞기·펼치기를 건너뛰고 결과를 바로 보여 준다."""

    mode: Literal["tarot_today"]
    spread: TarotSpread
    topic: TarotTopic


class TarotRequest(BaseModel):
    mode: Literal["tarot"]
    spread: TarotSpread
    topic: TarotTopic
    # 펼친 22장 중 고른 자리 번호(0~21), 고른 순서대로. 개수는 방식(1 또는 3)과 같아야 한다.
    picks: list[Annotated[int, Field(ge=0, le=DECK_SIZE - 1)]] = Field(min_length=1, max_length=3)

    @model_validator(mode="after")
    def _picks_match_spread(self):
        if len(self.picks) != SPREAD_SIZE[self.spread]:
            raise ValueError("고른 카드 수가 방식과 맞지 않습니다.")
        if len(set(self.picks)) != len(self.picks):
            raise ValueError("같은 자리를 두 번 고를 수 없습니다.")
        return self


# ---------- 쉼 화분 (§13) ----------
class GardenRequest(BaseModel):
    """지금 화분·도감·뱃지 조회."""

    mode: Literal["garden"]


class GardenPlantRequest(BaseModel):
    mode: Literal["garden_plant"]
    seed: Literal["random", "chosen"]
    # 직접 고를 수 있는 꽃은 '선택 꽃' 10종뿐이다. 무작위 꽃 이름을 보내 골라 심는 것을 여기서 막는다(422).
    flower: Optional[Literal[CHOSEN_IDS]] = None  # type: ignore[valid-type]

    @model_validator(mode="after")
    def _flower_matches_seed(self):
        if self.seed == "chosen" and self.flower is None:
            raise ValueError("심을 꽃을 골라 주세요.")
        if self.seed == "random" and self.flower is not None:
            raise ValueError("무작위 씨앗은 꽃을 고르지 않습니다.")
        return self


class GardenWaterRequest(BaseModel):
    mode: Literal["garden_water"]


class GardenCollectRequest(BaseModel):
    mode: Literal["garden_collect"]


class GardenClaimRequest(BaseModel):
    """완료한 미션의 물 받기 (§13-11). 완료 여부는 서버가 다시 판정하므로 화면이 보낸 값을 믿지 않는다."""

    mode: Literal["garden_claim"]
    mission_id: Literal[MISSION_IDS]  # type: ignore[valid-type]  # 없는 미션은 422
    # 포털 미션이면 서비스 slug. 쉼표 안 미션은 비워 둔다.
    target: Optional[str] = Field(default=None, max_length=64)


class GardenPotStyleRequest(BaseModel):
    """화분 디자인 고르기 (§13-13). 없는 디자인은 422, 잠긴 디자인은 서버가 다시 판정해 ok=false."""

    mode: Literal["garden_pot_style"]
    pot_style: Literal[POT_STYLE_IDS]  # type: ignore[valid-type]


# ---------- 쉼 화분 전시관 (§15) ----------
FLOWER_IDS: tuple[str, ...] = tuple(FLOWERS)


class GardenShowcaseSetRequest(BaseModel):
    """전시 켜기·끄기, 별명·대표 꽃 바꾸기. 별명 규칙·도감에 있는지는 서버 코드가 판정해 reason으로 답한다."""

    mode: Literal["garden_showcase_set"]
    is_on: bool
    # None이면 저장된 별명을 그대로 쓴다. 길이 상한은 넉넉히(정리 전 공백 포함) 두고, 실제 2~10자 규칙은 showcase.py가 본다.
    nickname: Optional[str] = Field(default=None, max_length=30)
    # 없는 꽃 이름은 422, 4개 이상도 422
    flowers: list[Literal[FLOWER_IDS]] = Field(default_factory=list, max_length=3)  # type: ignore[valid-type]

    @model_validator(mode="after")
    def _no_duplicate_flowers(self):
        if len(set(self.flowers)) != len(self.flowers):
            raise ValueError("같은 꽃을 두 번 고를 수 없습니다.")
        return self


class GardenShowcaseListRequest(BaseModel):
    mode: Literal["garden_showcase_list"]
    sort: Literal["recent", "hearts"] = "recent"
    page: int = Field(default=0, ge=0, le=500)


class GardenHeartRequest(BaseModel):
    mode: Literal["garden_heart"]
    showcase_id: str = Field(min_length=1, max_length=24)


# ---------- 쉼 포인트와 화분 장식 (§17) ----------
class GardenDecorBuyRequest(BaseModel):
    """장식 교환. 없는 장식은 422, 포인트가 모자라거나 이미 가진 장식은 서버가 판정해 ok=false."""

    mode: Literal["garden_decor_buy"]
    decor_id: Literal[DECOR_IDS]  # type: ignore[valid-type]


class GardenDecorPlaceRequest(BaseModel):
    """자리에 장식 놓기. decor_id가 null이면 그 자리를 비운다."""

    mode: Literal["garden_decor_place"]
    slot: Literal[SLOTS]  # type: ignore[valid-type]
    decor_id: Optional[Literal[DECOR_IDS]] = None  # type: ignore[valid-type]

    @model_validator(mode="after")
    def _decor_fits_slot(self):
        # 자리와 장식 종류는 고정된 표의 규칙이라 입력 형식 오류(422)로 막는다 (버섯을 하늘에 놓기 등).
        if self.decor_id is not None and DECOR_BY_ID[self.decor_id].slot != self.slot:
            raise ValueError("이 장식은 그 자리에 놓을 수 없습니다.")
        return self


class GardenDecorMoveRequest(BaseModel):
    """놓은 장식 옮기기 (§17-9). x·y는 화분 그림 칸(120 × 150) 안의 정수, 둘 다 null이면 제자리로."""

    mode: Literal["garden_decor_move"]
    slot: Literal[SLOTS]  # type: ignore[valid-type]
    x: Optional[int] = Field(default=None, ge=0, le=120)
    y: Optional[int] = Field(default=None, ge=0, le=150)

    @model_validator(mode="after")
    def _both_or_neither(self):
        if (self.x is None) != (self.y is None):
            raise ValueError("x와 y는 함께 보내거나 둘 다 비워야 합니다.")
        return self


class GardenDecorPoseRequest(BaseModel):
    """놓은 장식 좌우 반전·회전 (§17-10). flip·angle 모두 필수, 각도는 0~359 정수(시계 방향)."""

    mode: Literal["garden_decor_pose"]
    slot: Literal[SLOTS]  # type: ignore[valid-type]
    flip: bool
    angle: int = Field(ge=0, le=359)


AnyRequest = Annotated[
    Union[
        ZodiacRequest,
        SajuRequest,
        TestListRequest,
        TestSubmitRequest,
        TarotTodayRequest,
        TarotRequest,
        GardenRequest,
        GardenPlantRequest,
        GardenWaterRequest,
        GardenCollectRequest,
        GardenClaimRequest,
        GardenPotStyleRequest,
        GardenShowcaseSetRequest,
        GardenShowcaseListRequest,
        GardenHeartRequest,
        GardenDecorBuyRequest,
        GardenDecorPlaceRequest,
        GardenDecorMoveRequest,
        GardenDecorPoseRequest,
    ],
    Field(discriminator="mode"),
]


class DailyPauseRequest(RootModel[AnyRequest]):
    pass


# ---------- 응답 ----------
class Scores(BaseModel):
    overall: int = Field(ge=30, le=100)  # 총운만 100점 단위 (설계서 §16). 나머지는 별 5개.
    work: int = Field(ge=1, le=5)
    relation: int = Field(ge=1, le=5)
    rest: int = Field(ge=1, le=5)

    # computed_field: 저장하지 않고 overall에서 계산해 응답(JSON)에 함께 싣는 칸.
    # 단계 규칙을 화면이 따로 갖지 않게 서버가 계산해 준다.
    @computed_field
    @property
    def overall_grade(self) -> int:
        return overall_grade(self.overall)[0]

    @computed_field
    @property
    def overall_label(self) -> str:
        return overall_grade(self.overall)[1]


class Lucky(BaseModel):
    color: str
    number: int
    keyword: str


class ZodiacSign(BaseModel):
    key: str
    name: str
    symbol: str
    period: str


class PeriodDayOut(BaseModel):
    date: str
    weekday: str  # 월~일
    overall: int  # 그날 일간 총운 (오늘 운세와 같은 값, 30~100)
    relation_key: Optional[str] = None  # 사주만: 그날 일진과 나의 관계

    @computed_field
    @property
    def grade(self) -> int:
        return overall_grade(self.overall)[0]

    @computed_field
    @property
    def label(self) -> str:
        return overall_grade(self.overall)[1]


class PeriodResultFields(BaseModel):
    """주간·월간에서만 채워진다. 일간이면 period="day"이고 나머지는 비어 있다."""

    period: PeriodKind = "day"
    offset: int = 0
    range_start: str = ""
    range_end: str = ""
    days: list[PeriodDayOut] = Field(default_factory=list)
    best_days: list[str] = Field(default_factory=list)  # 힘내기 좋은 날
    rest_days: list[str] = Field(default_factory=list)  # 쉬어 가기 좋은 날
    relation_counts: dict[str, int] = Field(default_factory=dict)  # 사주만: 관계 key → 일수


class ZodiacResult(PeriodResultFields):
    mode: Literal["zodiac"] = "zodiac"
    date: str
    sign: ZodiacSign
    scores: Scores
    lucky: Lucky
    message: str
    message_source: Literal["ai", "fallback"]


class PillarInfo(BaseModel):
    hanja: str
    hangul: str
    stem_element: str  # 예: "화(불)"
    yin_yang: Literal["양", "음"]


class DayPillarInfo(PillarInfo):
    image: str  # 예: "세상을 비추는 태양"
    keywords: list[str]


class HourPillarInfo(PillarInfo):
    time_range: str  # 예: "11~13시"


class RelationInfo(BaseModel):
    key: str
    label: str
    description: str


class SajuResult(PeriodResultFields):
    mode: Literal["saju"] = "saju"
    date: str
    day_pillar: DayPillarInfo
    hour_pillar: Optional[HourPillarInfo]
    today_pillar: PillarInfo
    relation: RelationInfo
    scores: Scores
    lucky: Lucky
    message: str
    message_source: Literal["ai", "fallback"]


# ---------- 성향테스트 응답 ----------
class QuestionOut(BaseModel):
    # 축·성향 글자는 보내지 않는다: 답하기 전에 어느 쪽이 어떤 성향인지 보이면 결과가 흔들린다.
    id: str
    text: str
    a: str
    b: str


class ScaleOption(BaseModel):
    value: int
    label: str


class TestInfo(BaseModel):
    id: str
    title: str
    description: str
    notice: str
    scale: list[ScaleOption]
    questions: list[QuestionOut]


class TestListResult(BaseModel):
    mode: Literal["test_list"] = "test_list"
    tests: list[TestInfo]


class AxisOut(BaseModel):
    key: str
    name: str
    left_letter: str
    left_name: str
    right_letter: str
    right_name: str
    left_percent: float
    letter: str
    strength: Literal["balanced", "slight", "clear"]
    strength_label: str  # 예: "약간 계획 먼저 쪽", "두 성향을 오가는 균형형"


class SceneOut(BaseModel):
    key: str
    label: str
    text: str


class TypeOut(BaseModel):
    code: str
    name: str
    summary: str
    strengths: list[str]
    cautions: list[str]
    scenes: list[SceneOut]
    roles: list[str]
    rest: str


class PeerOut(BaseModel):
    code: str
    name: str
    text: str  # 잘 맞는 이유 또는 함께 일하는 팁


class TestSubmitResult(BaseModel):
    mode: Literal["test_submit"] = "test_submit"
    test_id: str
    type: TypeOut
    axes: list[AxisOut]
    mate: PeerOut
    clash: PeerOut
    notice: str


# ---------- 타로 응답 ----------
class TarotCardOut(BaseModel):
    position: str  # today(한 장) 또는 now / advice / flow
    position_label: str
    number: int
    roman: str
    key: str
    name: str
    name_en: str
    symbol: str
    reversed: bool
    orientation_label: str  # "정방향" / "역방향 · 점검할 때"
    keywords: list[str]
    meaning: str
    image: str  # 그림 파일 번호 "00"~"21" (화면이 tarot/<번호>.jpg를 보여 줌)


class TarotResult(BaseModel):
    mode: Literal["tarot"] = "tarot"
    date: str
    spread: Literal["one", "three"]
    topic: str
    topic_label: str
    cards: list[TarotCardOut]
    message: str
    message_source: Literal["ai", "fallback"]
    notice: str
    locked: bool  # True면 오늘 이미 고른 카드를 돌려준 것 (새로 보낸 picks는 쓰지 않음)
    attribution: str  # 카드 그림 출처 표기


class TarotTodayResult(BaseModel):
    mode: Literal["tarot_today"] = "tarot_today"
    drawn: bool
    result: Optional[TarotResult]


class FlowerInfo(BaseModel):
    id: str
    name: str
    group: Literal["random", "chosen"]
    meaning: str  # 화면은 피운 꽃의 꽃말만 보여 준다
    meaning_line: str


class PotOut(BaseModel):
    pot_no: int
    seed_kind: Literal["random", "chosen"]
    flower: str  # 그림용 꽃 id (무작위 씨앗도 보냄)
    flower_name: Optional[str]  # 무작위 씨앗은 만개 전까지 null: 화면에 이름만 숨긴다
    drops: int
    stage: int  # 0 씨앗 ~ 6 만개
    stage_name: str
    next_stage_at: Optional[int]  # 다음 단계가 되는 누적 방울 수 (만개면 null)
    bloom_at: int
    cheer: str  # 화분 아래 응원 글귀 (물 줄 때마다 바뀜)
    meaning: Optional[str]  # 꽃말: 만개했을 때만
    meaning_line: Optional[str]


class CollectionOut(BaseModel):
    flower: str
    name: str
    group: Literal["random", "chosen"]
    first_bloomed_on: str
    count: int
    meaning: str
    meaning_line: str


class BadgeOut(BaseModel):
    id: str
    kind: Literal["flower", "grand"]
    flower: Optional[str]
    name: str
    earned_on: str
    # 뱃지 통계 (§13-12): 숫자만 싣고 다른 사람 정보는 싣지 않는다
    holders: int
    my_rank: int
    percent: Optional[int]  # 화분을 심어 본 사람이 5명 미만이면 null


class MissionOut(BaseModel):
    id: str
    slot: int
    title: str
    target: str  # 「물 받기」 때 그대로 돌려보낼 값 (포털 미션의 서비스 slug)
    service_name: Optional[str]  # 완료한 서비스, 아직이면 권하는 서비스
    route: Optional[str]  # 그 서비스 주소 (포털 미션)
    tab: Optional[str]  # 그 일을 하는 쉼표 탭 (쉼표 안 미션)
    done: bool
    claimed: bool
    available: bool  # 포털 이용 기록을 읽지 못했으면 false


class PotStyleOut(BaseModel):
    id: str
    kind: Literal["milestone", "flower"]
    name: str
    unlocked: bool
    unlock_text: str  # 잠겨 있으면 여는 방법 안내


class MyShowcaseOut(BaseModel):
    """내 전시 설정 (§15). 한 번도 켜지 않았으면 is_on=false, nickname=null."""

    is_on: bool
    nickname: Optional[str]
    flowers: list[str]
    hearts_total: int
    hearts_today: int


class PointsOut(BaseModel):
    earned: int  # 지금까지 받은 포인트 (기록에서 계산)
    spent: int  # 교환에 쓴 포인트
    balance: int


class DecorOut(BaseModel):
    id: str
    name: str
    slot: Literal["soil", "ground", "air"]
    price: int
    owned: bool


class DecorLayoutOut(BaseModel):
    soil: Optional[str]
    ground: Optional[str]
    air: Optional[str]


class DecorPosOut(BaseModel):
    x: int
    y: int


class DecorPositionsOut(BaseModel):
    """자리마다 옮겨 둔 위치. null이면 처음 정해 둔 기본 위치에 그린다 (기본 위치는 화면 그림 코드가 안다)."""

    soil: Optional[DecorPosOut]
    ground: Optional[DecorPosOut]
    air: Optional[DecorPosOut]


class DecorPoseOut(BaseModel):
    flip: bool
    angle: int


class DecorPosesOut(BaseModel):
    """자리마다 장식 모양 (좌우 반전·각도). 기록이 없어도 늘 값이 있다(뒤집지 않음·0도)."""

    soil: DecorPoseOut
    ground: DecorPoseOut
    air: DecorPoseOut


class GardenState(BaseModel):
    pot: Optional[PotOut]
    today_waters: int
    daily_limit: int
    base_water: int  # 미션 없이 매일 받는 물
    water_left: int  # 지금 줄 수 있는 물 (기본 + 받은 미션 − 오늘 준 물)
    test_mode: bool  # 물 제한 없는 테스트 모드인지 (미리보기 서버 전용, 화면에 표시)
    missions: list[MissionOut]
    collection: list[CollectionOut]
    badges: list[BadgeOut]
    catalog: list[FlowerInfo]  # 꽃 20종 이름표 (그림은 화면이 id로 그린다)
    message: str
    pot_style: str  # 지금 쓰는 화분 디자인 (§13-13)
    pot_styles: list[PotStyleOut]  # 화분 25종과 열림 여부
    my_showcase: MyShowcaseOut  # 전시관 설정 (§15)
    points: PointsOut  # 쉼 포인트 (§17)
    decor: list[DecorOut]  # 장식 12종과 가졌는지
    decor_layout: DecorLayoutOut  # 놓은 장식
    decor_pos: DecorPositionsOut  # 옮겨 둔 장식 위치 (§17-9)
    decor_pose: DecorPosesOut  # 장식 좌우 반전·각도 (§17-10)


GardenReason = Literal[
    "pot_exists", "no_pot", "bloomed", "daily_limit", "no_water", "duplicate", "not_bloomed", "not_done", "claimed",
    "pot_locked", "nickname_invalid", "nickname_banned", "nickname_taken", "flower_not_collected",
    "points_short", "decor_owned", "decor_not_owned", "decor_slot_empty",
]


class GardenResult(BaseModel):
    """화분 요청의 공통 응답. 막힌 요청도 오류가 아니라 ok=false와 이유로 돌려준다."""

    mode: Literal[
        "garden", "garden_plant", "garden_water", "garden_collect", "garden_claim", "garden_pot_style", "garden_showcase_set",
        "garden_decor_buy", "garden_decor_place", "garden_decor_move", "garden_decor_pose",
    ]
    ok: bool
    reason: Optional[GardenReason]
    stage_up: bool
    new_badges: list[BadgeOut]
    new_pot_styles: list[str]  # 이번에 새로 열린 화분 id (도감에 담을 때)
    points_gained: int  # 이번 요청으로 늘어난 포인트 (물 주기로 단계가 오르거나, 도감에 담아 새 뱃지를 받을 때)
    garden: GardenState


class ShowcasePotOut(BaseModel):
    stage: int
    stage_name: str
    flower: str  # 그림용 꽃 id
    flower_name: Optional[str]  # 무작위 씨앗은 만개 전까지 null (내 화면과 같은 규칙)


class ShowcaseCardOut(BaseModel):
    """전시관 카드 한 장. user_id·포털 아이디는 싣지 않는다."""

    showcase_id: str
    nickname: str
    pot: Optional[ShowcasePotOut]  # null이면 「잠시 쉬는 중」
    pot_style: str
    decor_layout: DecorLayoutOut  # 놓은 장식 (§17)
    decor_pos: DecorPositionsOut  # 옮겨 둔 장식 위치 (§17-9)
    decor_pose: DecorPosesOut  # 장식 좌우 반전·각도 (§17-10)
    flowers: list[str]
    badge_count: int
    book_count: int
    hearts: int
    hearted_today: bool  # 내가 오늘 이 화분에 하트를 보냈는지
    is_mine: bool


class ShowcaseListResult(BaseModel):
    mode: Literal["garden_showcase_list"] = "garden_showcase_list"
    sort: Literal["recent", "hearts"]
    page: int
    items: list[ShowcaseCardOut]
    has_more: bool


class HeartResult(BaseModel):
    mode: Literal["garden_heart"] = "garden_heart"
    ok: bool
    reason: Optional[Literal["already", "own", "not_found"]]
    showcase_id: str
    hearts: int
    hearted_today: bool


# AI에게 받는 형식. 필드에 기본값을 두지 않아야(=required) 제공자의 strict 스키마 규칙과 맞는다.
class FortuneText(BaseModel):
    message: str
