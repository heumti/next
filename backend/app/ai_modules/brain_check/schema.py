from typing import Annotated, Literal, Optional, Union

import re

from pydantic import BaseModel, Field, RootModel, field_validator, model_validator

Game = Literal["nback", "rule", "stroop", "rotation", "hanoi", "digits"]
SessionId = Annotated[str, Field(pattern=r"^[0-9a-f]{32}$")]


class StartRequest(BaseModel):
    mode: Literal["start"]
    game: Game
    # 기억 짝 찾기의 N(몇 칸 전과 비교할지). 없으면 2단계로 시작합니다. 규칙 찾기에는 단계가 없습니다.
    level: Optional[int] = Field(default=None, ge=1, le=6)
    # 종합 모의 세트 안에서 시작할 때만. 세트의 "다음 차례 게임"만 시작할 수 있습니다(설계서 §11-4).
    set_id: Optional[SessionId] = None
    # 기억 짝 찾기 자동 단계(§17): 3구간으로 나눠 구간 점수에 따라 단계를 바꿉니다.
    adaptive: bool = False

    @model_validator(mode="after")
    def _level_only_for_nback(self):
        if self.game != "nback" and self.level is not None:
            raise ValueError("단계(level)는 기억 짝 찾기에서만 고를 수 있습니다.")
        if self.adaptive and (self.game != "nback" or self.set_id is not None):
            # 세트는 모두가 같은 조건으로 하는 비교용이라 단계 고정만 씁니다.
            raise ValueError("자동 단계는 종합 세트 밖의 기억 짝 찾기에서만 쓸 수 있습니다.")
        return self


Peg = Annotated[int, Field(ge=0, le=2)]


class Answer(BaseModel):
    """게임마다 쓰는 칸이 다릅니다. 어느 칸이 꼭 있어야 하는지는 핸들러가 games.ANSWER_FIELD로 확인합니다(없거나 남는 칸이면 422)."""

    index: int = Field(ge=0, le=99)
    # 보기형 게임: nback 1=같아요 0=넘김 / rule 보기 0~3 / stroop 색 0~3 / rotation 0=같음 1=뒤집힘. -1=시간 초과.
    # 게임별 범위는 핸들러가 games.CHOICE_RANGE로 한 번 더 확인합니다.
    choice: Optional[int] = Field(default=None, ge=-1, le=3)
    # 원판 옮기기: [출발 막대, 도착 막대] 목록과 첫 이동까지 걸린 시간
    moves: Optional[list[tuple[Peg, Peg]]] = Field(default=None, max_length=60)
    plan_ms: Optional[int] = Field(default=None, ge=0, le=600000)
    # 숫자 순서 기억: 입력한 숫자
    digits: Optional[str] = Field(default=None, pattern=r"^[0-9]{0,12}$")
    # 원판 옮기기는 문제당 90초라 60초 한도를 넘을 수 있어 넉넉히 둡니다.
    rt_ms: int = Field(ge=0, le=120000)


class NbackBlockRequest(BaseModel):
    """자동 단계 기억 짝 찾기에서 한 구간을 끝냈을 때. 답은 그 구간 안의 번호(0부터)로 보냅니다."""

    mode: Literal["nback_block"]
    session_id: SessionId
    # 몇 번째 구간의 답인지(0부터). 응답이 끊겨 다시 보낸 요청을 알아보는 데 씁니다(설계서 §18-2).
    block: Optional[int] = Field(default=None, ge=0, le=2)
    answers: list[Answer] = Field(max_length=30)

    @model_validator(mode="after")
    def _unique_index(self):
        if len({a.index for a in self.answers}) != len(self.answers):
            raise ValueError("같은 칸에 답이 두 번 들어 있습니다.")
        return self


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


class ReviewRequest(BaseModel):
    """틀린 문제 다시 보기(설계서 §18-3). 제출한 판만 볼 수 있습니다."""

    mode: Literal["review"]
    session_id: SessionId


class ResultRequest(BaseModel):
    """지난 기록 열기(설계서 §20-4). 제출한 판의 결과 화면을 다시 그릴 재료를 돌려줍니다."""

    mode: Literal["result"]
    session_id: SessionId


class SetStartRequest(BaseModel):
    mode: Literal["set_start"]
    nback_level: Optional[int] = Field(default=None, ge=1, le=6)  # 없으면 가장 최근에 한 단계(없으면 2)


class SetStatusRequest(BaseModel):
    mode: Literal["set_status"]


class SetReportRequest(BaseModel):
    mode: Literal["set_report"]
    set_id: SessionId


class GrowthRequest(BaseModel):
    mode: Literal["growth"]
    game: Game
    level: Optional[int] = Field(default=None, ge=1, le=6)

    @model_validator(mode="after")
    def _level_only_for_nback(self):
        if self.game != "nback" and self.level is not None:
            raise ValueError("단계(level)는 기억 짝 찾기에서만 고를 수 있습니다.")
        return self


class HabitRequest(BaseModel):
    mode: Literal["habit"]
    # 하루의 경계를 이용자 지역 자정으로 맞추려고 브라우저 시간대를 받습니다(UTC와의 차이, 분). 기본은 한국(+9시간).
    tz_offset_min: int = Field(default=540, ge=-720, le=840)


class SetGoalRequest(BaseModel):
    mode: Literal["set_goal"]
    goal_days: Optional[int] = Field(ge=1, le=7)  # null이면 목표 끄기. 빠뜨린 요청은 실수일 수 있어 기본값 없이 필수
    tz_offset_min: int = Field(default=540, ge=-720, le=840)


class StandingRequest(BaseModel):
    """참여자 중 내 위치(설계서 §14). session_id(이 판) 또는 game(내 최고 점수) 중 하나만 받습니다."""

    mode: Literal["standing"]
    session_id: Optional[SessionId] = None
    game: Optional[Game] = None
    level: Optional[int] = Field(default=None, ge=1, le=6)

    @model_validator(mode="after")
    def _one_target(self):
        if (self.session_id is None) == (self.game is None):
            raise ValueError("session_id와 game 중 하나만 보내 주세요.")
        if self.game == "nback" and self.level is None:
            raise ValueError("기억 짝 찾기는 단계(level)가 필요합니다.")
        if self.level is not None and self.game != "nback":
            raise ValueError("단계(level)는 기억 짝 찾기에서만 고를 수 있습니다.")
        return self


class ProfileRequest(BaseModel):
    mode: Literal["profile"]


# 사칭 단어와 짧은 비속어. 완벽한 필터가 아니라서 화면에 "실명·아이디를 쓰지 마세요" 안내를 함께 둡니다(설계서 §15-3).
BLOCKED_WORDS = (
    "관리자", "운영자", "운영진", "admin", "administrator", "moderator", "root", "system", "시스템",
    "시발", "씨발", "병신", "개새", "좆", "fuck", "shit",
)
NICKNAME_RE = re.compile(r"^[가-힣A-Za-z0-9_]{2,12}$")


class SetProfileRequest(BaseModel):
    mode: Literal["set_profile"]
    nickname: str
    leaderboard_on: bool

    @field_validator("nickname")
    @classmethod
    def _nickname_rules(cls, v: str) -> str:
        v = v.strip()
        if not NICKNAME_RE.fullmatch(v):
            raise ValueError("별명은 2~12자의 한글·영문·숫자·밑줄(_)만 쓸 수 있어요.")
        low = v.lower()
        if any(w in low for w in BLOCKED_WORDS):
            raise ValueError("쓸 수 없는 말이 들어 있어요. 다른 별명을 골라 주세요.")
        return v


class LeaderboardRequest(BaseModel):
    mode: Literal["leaderboard"]
    game: Game
    level: Optional[int] = Field(default=None, ge=1, le=6)
    tz_offset_min: int = Field(default=540, ge=-720, le=840)  # 달성 날짜·주 경계를 이용자 지역 기준으로
    period: Literal["week", "all"] = "week"  # 기본은 이번 주(매주 새로 경쟁)

    @model_validator(mode="after")
    def _level_rule(self):
        if self.game == "nback" and self.level is None:
            raise ValueError("기억 짝 찾기는 단계(level)가 필요합니다.")
        if self.game != "nback" and self.level is not None:
            raise ValueError("단계(level)는 기억 짝 찾기에서만 고를 수 있습니다.")
        return self


# 요청 하나에 기능이 여러 개라 mode 값으로 어느 모델로 검사할지 고릅니다(discriminated union).
# RootModel을 쓰는 이유: 라우터는 request_model.model_validate(payload)를 한 번만 부르므로,
# 모드가 여러 개여도 "모델 하나"로 감싸 두어야 하기 때문.
AnyRequest = Annotated[
    Union[
        StartRequest,
        SubmitRequest,
        HistoryRequest,
        ExplainRequest,
        SetStartRequest,
        SetStatusRequest,
        SetReportRequest,
        GrowthRequest,
        HabitRequest,
        SetGoalRequest,
        StandingRequest,
        ProfileRequest,
        SetProfileRequest,
        LeaderboardRequest,
        NbackBlockRequest,
        ReviewRequest,
        ResultRequest,
    ],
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
