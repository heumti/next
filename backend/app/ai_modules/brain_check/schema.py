from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, model_validator

Game = Literal["nback", "rule", "stroop", "rotation"]
SessionId = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]


class StartRequest(BaseModel):
    mode: Literal["start"]
    game: Game
    # 기억 짝 찾기의 N(몇 칸 전과 비교할지). 없으면 2단계로 시작합니다. 규칙 찾기에는 단계가 없습니다.
    level: Optional[int] = Field(default=None, ge=1, le=6)

    @model_validator(mode="after")
    def _level_only_for_nback(self):
        if self.game != "nback" and self.level is not None:
            raise ValueError("단계(level)는 기억 짝 찾기에서만 고를 수 있습니다.")
        return self


class Answer(BaseModel):
    index: int = Field(ge=0, le=99)
    # nback: 1=같아요 0=넘김 / rule: 보기 0~3 / stroop: 색 0~3 / rotation: 0=같음 1=뒤집힘. -1=시간 초과.
    # 게임별 범위는 핸들러가 games.CHOICE_RANGE로 한 번 더 확인합니다.
    choice: int = Field(ge=-1, le=3)
    rt_ms: int = Field(ge=0, le=60000)


class SubmitRequest(BaseModel):
    mode: Literal["submit"]
    session_id: SessionId
    answers: list[Answer] = Field(max_length=30)

    @model_validator(mode="after")
    def _unique_index(self):
        # 같은 문항에 답을 두 번 보내 유리한 쪽을 고르게 하지 못하도록 막습니다.
        indexes = [a.index for a in self.answers]
        if len(indexes) != len(set(indexes)):
            raise ValueError("같은 문항에 답이 두 번 들어 있습니다.")
        return self


class HistoryRequest(BaseModel):
    mode: Literal["history"]
    game: Optional[Game] = None
    limit: int = Field(default=10, ge=1, le=30)


class ExplainRequest(BaseModel):
    mode: Literal["explain"]
    session_id: SessionId


# 요청 하나에 기능이 여러 개라 mode 값으로 어느 모델로 검사할지 고릅니다(discriminated union).
# RootModel을 쓰는 이유: 라우터는 request_model.model_validate(payload)를 한 번만 부르므로,
# 모드가 여러 개여도 "모델 하나"로 감싸 두어야 하기 때문.
AnyRequest = Annotated[
    Union[StartRequest, SubmitRequest, HistoryRequest, ExplainRequest],
    Field(discriminator="mode"),
]


class BrainCheckRequest(RootModel[AnyRequest]):
    pass


class Explanation(BaseModel):
    """AI 해설 형식. chat_json 규칙대로 모든 필드를 기본값 없이 required로 둡니다."""

    summary: str
    strengths: list[str]
    improvements: list[str]
    practice_tip: str
