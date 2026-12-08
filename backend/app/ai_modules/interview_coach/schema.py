"""입출력 형식(스키마). 설계서 §3.

1. 요청(InterviewCoachRequest): action 값으로 다섯 형식 중 하나를 고릅니다. 어긋나면 라우터가 422.
2. AI 출력(Judgments, Coaching, FollowupJudgment): chat_json이 이 형식으로만 답하게 강제합니다.
   OpenAI 구조화 출력 규칙상 모든 필드를 기본값 없이 required로 둡니다.
3. 응답: 화면이 받는 결과. 점수·등급은 코드(scoring.py)만 채웁니다.
"""

from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, StringConstraints

Track = Literal["ai", "backend", "frontend"]
Status = Literal["covered", "partial", "missing"]

SessionId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=8, max_length=64)]
# 앞뒤 공백만 있는 답이 길이 검사를 통과하지 않도록 먼저 잘라 냅니다.
AnswerText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=20, max_length=2000)]
FollowupText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=1000)]
TermId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]


# ---------- 1. 요청 ----------
class StartRequest(BaseModel):
    action: Literal["start"]
    track: Track
    count: int = Field(default=3, ge=3, le=5)


class AnswerRequest(BaseModel):
    action: Literal["answer"]
    session_id: SessionId
    index: int = Field(ge=0, le=4)
    text: AnswerText
    # 답하기 전에 열어 본 용어 id (설계서 §11-6). 서버는 그 문항에서 보여 줄 수 있었던 용어만 남겨 저장합니다.
    # 따로 요청하지 않고 답변과 함께 받는 이유: 요청 수가 늘지 않고, 혼자 하는 연습이라 속여서 얻는 이득이 없습니다.
    opened_terms: list[TermId] = Field(default_factory=list, max_length=20)


class FollowupRequest(BaseModel):
    action: Literal["followup"]
    session_id: SessionId
    index: int = Field(ge=0, le=4)
    text: FollowupText


class SkipRequest(BaseModel):
    action: Literal["skip"]  # 꼬리질문을 건너뛰고 모범 답안 요지를 받음
    session_id: SessionId
    index: int = Field(ge=0, le=4)


class NextRequest(BaseModel):
    action: Literal["next"]
    session_id: SessionId


class ReportRequest(BaseModel):
    action: Literal["report"]
    track: Optional[Track] = None


class InterviewCoachRequest(
    RootModel[
        Annotated[
            Union[StartRequest, AnswerRequest, FollowupRequest, SkipRequest, NextRequest, ReportRequest],
            # action 값만 보고 바로 형식을 고릅니다. 틀리면 "어느 action의 어느 필드"가 틀렸는지 오류에 나옵니다.
            Field(discriminator="action"),
        ]
    ]
):
    """포털은 서비스마다 요청 모델을 하나만 받으므로 action 값으로 형식을 나눕니다. 핸들러는 req.root를 씁니다."""


# ---------- 2. AI 출력 ----------
class PointJudgment(BaseModel):
    point_id: str
    status: Status
    quote: str  # 답변에서 그대로 복사한 근거 문장. 없으면 빈 문자열


class Note(BaseModel):
    quote: str  # 답변에서 그대로 복사한 문장
    note: str  # 짧은 설명


class Judgments(BaseModel):
    items: list[PointJudgment]
    extras: list[Note]  # 채점표에는 없지만 의미 있는 언급 (점수에는 넣지 않음)
    misconceptions: list[Note]  # 사실과 다르거나 오해한 설명 (점수에는 넣지 않고 경고로만)


class Coaching(BaseModel):
    point_id: str  # 후보 중 답변과 가장 자연스럽게 이어지는 포인트. 대상이 없으면 빈 문자열
    feedback: str
    followup_question: str  # 대상이 없으면 빈 문자열


class Evaluation(BaseModel):
    """답변 판정과 코칭을 한 번의 AI 호출로 받는 형식 (호출 수를 줄이려고 합침)."""

    items: list[PointJudgment]
    extras: list[Note]
    misconceptions: list[Note]
    followup_point_id: str  # 꼬리질문 대상. 코드가 후보 안인지 다시 확인함. 없으면 빈 문자열
    followup_question: str
    feedback: str


class FollowupJudgment(BaseModel):
    status: Status
    quote: str


class Variant(BaseModel):
    text: str


# ---------- 3. 응답 ----------
class TermView(BaseModel):
    id: str
    word: str
    short: str
    surfaces: list[str]  # 보여 준 질문 문장에 실제로 쓰인 표기. 화면이 이 글자에 밑줄을 긋습니다 (없으면 목록에만 표시)


class QuestionView(BaseModel):
    id: str
    topic: str
    text: str  # 실제로 묻는 문장 (상황 변형일 수 있음)
    base_text: str  # 질문 은행의 원래 문장. 채점표는 이 질문 기준입니다.
    # 용어 사전. 답하기 전에는 정답 개념·채점 단어와 겹치는 용어를 서버가 빼고 보냅니다(화면을 고쳐도 볼 수 없음).
    terms: list[TermView] = []


class PointView(BaseModel):
    id: str
    label: str
    weight: int
    required: bool
    status: Status
    quote: str
    downgraded: bool  # AI가 다뤘다고 했지만 답변에서 근거를 찾지 못해 '안 다룸'으로 내린 경우


class NoteView(BaseModel):
    quote: str
    note: str


class ModelPoint(BaseModel):
    id: str
    label: str
    explain: str


class FollowupView(BaseModel):
    point_id: str
    point_label: str
    question: str


class StartResult(BaseModel):
    action: Literal["start"] = "start"
    session_id: str
    track: Track
    track_label: str
    total: int
    index: int
    question: QuestionView


class ScoreCard(BaseModel):
    action: Literal["answer", "followup", "skip"]
    session_id: str
    index: int
    total: int
    question: QuestionView
    score: int
    grade: str
    points: list[PointView]
    feedback: str
    extras: list[NoteView]
    misconceptions: list[NoteView]
    followup: Optional[FollowupView]
    followup_answered: bool
    followup_skipped: bool
    # 모범 답안 요지: 꼬리질문이 없거나, 답했거나, 건너뛴 뒤에만 채웁니다 (먼저 보이면 꼬리질문이 의미 없음).
    model_answer: Optional[list[ModelPoint]] = None
    improved: Optional[bool] = None  # followup 응답에서만: 꼬리질문으로 점수가 올랐는지
    term_help: bool = False  # 답하기 전에 용어 설명을 열어 봤는지. 점수에는 영향 없음 (표시만)


class SummaryItem(BaseModel):
    question_id: str
    question: str
    topic: str
    score: int
    grade: str
    term_help: bool = False


class Summary(BaseModel):
    items: list[SummaryItem]
    average: int
    strengths: list[str]
    to_improve: list[str]


class NextResult(BaseModel):
    action: Literal["next"] = "next"
    session_id: str
    done: bool
    total: int
    index: Optional[int] = None
    question: Optional[QuestionView] = None
    summary: Optional[Summary] = None


class TrackStat(BaseModel):
    track: Track
    track_label: str
    count: int  # 답한 문항 수
    average: int


class WeakPoint(BaseModel):
    question_id: str
    point_id: str
    label: str
    topic: str
    missed: int


class RecentSession(BaseModel):
    date: str
    track: Track
    track_label: str
    average: int
    answered: int


class ReportResult(BaseModel):
    action: Literal["report"] = "report"
    session_count: int
    by_track: list[TrackStat]
    weak_points: list[WeakPoint]
    recent: list[RecentSession]
