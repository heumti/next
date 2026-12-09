"""입출력 형식(스키마). 라우터가 요청을 DailyPauseRequest로 검사해 틀리면 422를 돌려준다."""

from datetime import date
from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, model_validator

from .clock import today_kst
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


class TarotRequest(BaseModel):
    mode: Literal["tarot"]
    spread: Literal["one", "three"]  # 한 장 / 세 장(지금·조언·흐름)
    topic: Literal["today", "work", "relation"]


AnyRequest = Annotated[
    Union[ZodiacRequest, SajuRequest, TestListRequest, TestSubmitRequest, TarotRequest],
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


# AI에게 받는 형식. 필드에 기본값을 두지 않아야(=required) 제공자의 strict 스키마 규칙과 맞는다.
class FortuneText(BaseModel):
    message: str
