"""입출력 형식(스키마). 라우터가 요청을 DailyPauseRequest로 검사해 틀리면 422를 돌려준다."""

from datetime import date
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, model_validator

from .clock import today_kst
from .garden import CHOSEN_IDS
from .tarot import DECK_SIZE, SPREAD_SIZE
from .work_style_questions import QUESTIONS, TEST_ID


# ---------- 요청 ----------
class ZodiacRequest(BaseModel):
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


class SajuRequest(BaseModel):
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
    ],
    Field(discriminator="mode"),
]


class DailyPauseRequest(RootModel[AnyRequest]):
    pass


# ---------- 응답 ----------
class Scores(BaseModel):
    overall: int = Field(ge=1, le=5)
    work: int = Field(ge=1, le=5)
    relation: int = Field(ge=1, le=5)
    rest: int = Field(ge=1, le=5)


class Lucky(BaseModel):
    color: str
    number: int
    keyword: str


class ZodiacSign(BaseModel):
    key: str
    name: str
    symbol: str
    period: str


class ZodiacResult(BaseModel):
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


class SajuResult(BaseModel):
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


class GardenState(BaseModel):
    pot: Optional[PotOut]
    today_waters: int
    daily_limit: int
    cooldown_sec: int
    retry_after_sec: int  # 0이면 지금 물을 줄 수 있음 (하루 횟수는 따로 확인)
    collection: list[CollectionOut]
    badges: list[BadgeOut]
    catalog: list[FlowerInfo]  # 꽃 20종 이름표 (그림은 화면이 id로 그린다)
    message: str


GardenReason = Literal["pot_exists", "no_pot", "bloomed", "daily_limit", "cooldown", "not_bloomed"]


class GardenResult(BaseModel):
    """네 가지 화분 요청의 공통 응답. 막힌 요청도 오류가 아니라 ok=false와 이유로 돌려준다."""

    mode: Literal["garden", "garden_plant", "garden_water", "garden_collect"]
    ok: bool
    reason: Optional[GardenReason]
    stage_up: bool
    new_badges: list[BadgeOut]
    garden: GardenState


# AI에게 받는 형식. 필드에 기본값을 두지 않아야(=required) 제공자의 strict 스키마 규칙과 맞는다.
class FortuneText(BaseModel):
    message: str
