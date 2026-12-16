"""입출력 형식(스키마). 설계서 §3.

1. 요청(InterviewCoachRequest): action 값으로 여덟 형식 중 하나를 고릅니다. 어긋나면 라우터가 422.
2. AI 출력(Judgments, Coaching, FollowupJudgment): chat_json이 이 형식으로만 답하게 강제합니다.
   OpenAI 구조화 출력 규칙상 모든 필드를 기본값 없이 required로 둡니다.
3. 응답: 화면이 받는 결과. 점수·등급은 코드(scoring.py)만 채웁니다.
"""

from typing import Annotated, Literal, Optional, Union

from pydantic import BaseModel, Field, RootModel, StringConstraints, field_validator, model_validator

Track = Literal["ai", "backend", "frontend"]
Status = Literal["covered", "partial", "missing"]

SessionId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=8, max_length=64)]
# 앞뒤 공백만 있는 답이 길이 검사를 통과하지 않도록 먼저 잘라 냅니다.
AnswerText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=20, max_length=2000)]
FollowupText = Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=1000)]
TermId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=40)]
QuestionId = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=64)]


# ---------- 1. 요청 ----------
class StartRequest(BaseModel):
    action: Literal["start"]
    # 다시 풀기(question_id)일 때는 트랙을 그 질문에서 정하므로 비워도 됩니다. 일반 시작은 필수.
    track: Optional[Track] = None
    count: int = Field(default=3, ge=3, le=5)
    # 다시 풀기 (설계서 §24): 이 질문 1개짜리 연습을 만들고 지난번 답과 비교합니다. count는 무시합니다.
    question_id: Optional[QuestionId] = None

    @field_validator("question_id")
    @classmethod
    def _known_question(cls, v: Optional[str]) -> Optional[str]:
        # 질문 은행에 없는 id는 형식 오류(422)로 막습니다. 함수 안에서 import해 모듈 순환을 피합니다.
        from . import bank

        if v is not None and v not in bank.QUESTIONS_BY_ID:
            raise ValueError("unknown question_id")
        return v

    @model_validator(mode="after")
    def _need_track(self):
        if self.question_id is None and self.track is None:
            raise ValueError("track is required")
        return self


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


class ResumeRequest(BaseModel):
    action: Literal["resume"]  # 끊김·새로고침 뒤 저장된 상태 다시 받기 (설계서 §22-3, AI 호출 없음)
    session_id: SessionId


class ReportRequest(BaseModel):
    action: Literal["report"]
    track: Optional[Track] = None


# ---------- 1-2. 코드 점검 요청 (설계서 §13-6) ----------
Language = Literal["python", "javascript"]
# 전문 상한(규칙 검사·지도가 봄)과 AI 범위 상한(AI가 봄)을 나눕니다 (설계서 §17). 규칙 검사는 1,000줄도 1초 안이지만
# AI는 입력이 길수록 느리고 비싸서, AI가 한 번에 보는 양은 이전 상한(200줄·6,000자)을 그대로 둡니다.
MAX_CODE_LINES = 1000
MAX_CODE_CHARS = 40000
MAX_RANGE_LINES = 200
MAX_RANGE_CHARS = 6000


def _normalize_code(code: str) -> str:
    """윈도우 줄바꿈(\r\n)을 \n으로 맞춥니다. 줄 번호를 화면·규칙 검사·AI가 똑같이 세기 위함."""
    return code.replace("\r\n", "\n").replace("\r", "\n")


def _check_code(code: str) -> str:
    if not code.strip():
        raise ValueError("코드를 붙여 넣어 주세요.")
    lines = len(code.rstrip("\n").split("\n"))
    if lines > MAX_CODE_LINES:
        raise ValueError(f"코드는 {MAX_CODE_LINES}줄까지 점검할 수 있습니다 (지금 {lines}줄).")
    return code


class SelfNote(BaseModel):
    """'먼저 짚어 보기'에서 사용자가 고른 줄과 한 줄 설명."""

    line: int = Field(ge=1, le=MAX_CODE_LINES)
    note: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=200)]


class ReviewRequest(BaseModel):
    """1단계: 전문을 규칙 검사·코드 지도로 봅니다 (AI 없음). 먼저 짚어 보기는 범위를 고른 뒤 2단계로 보냅니다."""

    action: Literal["review"]
    language: Language
    code: str = Field(max_length=MAX_CODE_CHARS)

    _normalize = field_validator("code", mode="before")(lambda v: _normalize_code(v) if isinstance(v, str) else v)
    _check = field_validator("code")(_check_code)


class ReviewAIRequest(BaseModel):
    """2단계: 1단계 점검의 고른 범위에 AI 의견을 붙입니다 (설계서 §16·§17).

    코드 원문은 서버에 저장하지 않으므로 화면이 1단계와 같은 전문을 다시 보냅니다.
    서버는 다시 받은 코드로 규칙 검사를 돌려 1단계 기록과 대조합니다.
    """

    action: Literal["review_ai"]
    review_id: SessionId
    language: Language
    code: str = Field(max_length=MAX_CODE_CHARS)
    range: tuple[int, int]  # AI가 볼 줄 범위 (시작, 끝), 1부터
    self_notes: list[SelfNote] = Field(default_factory=list, max_length=3)

    _normalize = field_validator("code", mode="before")(lambda v: _normalize_code(v) if isinstance(v, str) else v)
    _check = field_validator("code")(_check_code)

    @model_validator(mode="after")
    def _range_and_notes(self):
        lines = self.code.rstrip("\n").split("\n")
        start, end = self.range
        if not (1 <= start <= end <= len(lines)):
            raise ValueError("고른 범위가 코드 밖입니다.")
        if end - start + 1 > MAX_RANGE_LINES or len("\n".join(lines[start - 1:end])) > MAX_RANGE_CHARS:
            raise ValueError(f"AI가 볼 범위는 {MAX_RANGE_LINES}줄·{MAX_RANGE_CHARS:,}자까지 고를 수 있습니다.")
        if any(not (start <= n.line <= end) for n in self.self_notes):
            raise ValueError("짚어 본 줄은 고른 범위 안이어야 합니다.")
        return self


class RecheckRequest(BaseModel):
    action: Literal["recheck"]  # 고친 코드를 규칙 검사로만 다시 확인 (AI 호출 없음)
    review_id: SessionId
    code: str = Field(max_length=MAX_CODE_CHARS)

    _normalize = field_validator("code", mode="before")(lambda v: _normalize_code(v) if isinstance(v, str) else v)
    _check = field_validator("code")(_check_code)


class InterviewCoachRequest(
    RootModel[
        Annotated[
            Union[StartRequest, AnswerRequest, FollowupRequest, SkipRequest, NextRequest, ResumeRequest, ReportRequest,
                  ReviewRequest, ReviewAIRequest, RecheckRequest],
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


class AIOpinion(BaseModel):
    """AI가 추가로 짚는 의견 하나. 줄 범위와 코드 조각은 코드가 실제 코드에서 다시 확인합니다."""

    category: str  # review_rules.AI_CATEGORIES의 키. 목록 밖이면 버림
    severity: str  # "should" 또는 "note". 그 밖의 값(must 등)은 코드가 should로 낮춤
    line_start: int
    line_end: int
    snippet: str  # 해당 줄에서 그대로 복사한 코드 조각
    title: str
    impact: str
    direction: str
    example: str  # 최대 3줄. 넘으면 코드가 자름


class TailoredNote(BaseModel):
    rule_id: str  # 확정 지적 규칙 id
    text: str  # 이 코드에 맞춘 설명 한 줄


class SelfFeedback(BaseModel):
    index: int  # self_notes 순서 (0부터)
    verdict: str  # reason_ok / reason_differs (확정 지적과 같은 곳) · valid / fine (그 밖)
    text: str


class ReviewAI(BaseModel):
    """코드 점검 한 번에 AI에게서 받는 것 (호출 1회, 설계서 §13-5)."""

    opinions: list[AIOpinion]
    tailored: list[TailoredNote]
    self_feedback: list[SelfFeedback]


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
    # 코드 점검에서 고치지 않은 지적과 이어진 질문이면 꼬리표 문구 (설계서 §27). 없으면 None.
    review_link: Optional[str] = None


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


class PointRef(BaseModel):
    id: str
    label: str
    prev: Status  # 지난번 판정
    now: Status  # 이번 판정
    # 두 판정 중 하나가 '부분'인 변화(부분 ↔ 다룸). §25 측정에서 AI 판정이 흔들린 곳이 모두 이 경계였습니다(§26).
    edge: bool


class CompareView(BaseModel):
    """다시 풀기에서 지난번 답과의 비교 (설계서 §24-3). 나누는 규칙은 scoring.compare_points."""

    prev_score: int
    prev_grade: str
    prev_date: str  # YYYY-MM-DD
    prev_answer_text: str  # 채점 뒤 카드에서만 내려갑니다 (답하기 전에 보면 베껴 고치기가 됨, §24-8 4번)
    gained: list[PointRef]  # 안 다룸·부분 → 다룸
    still: list[PointRef]  # 두 번 다 다루지 못함
    lost: list[PointRef]  # 다룸 → 안 다룸·부분


class RetryInfo(BaseModel):
    """다시 풀기 시작 화면 머리의 "지난번 N점". 지난번 답 원문은 여기 싣지 않습니다."""

    prev_score: int
    prev_grade: str
    prev_date: str


class StudyTermView(BaseModel):
    """채점을 기다리는 동안 보여 줄 용어 (설계서 §22-5). 이번 연습 밖 문항에서 고릅니다."""

    id: str
    word: str
    short: str
    topic: str  # 이 용어가 나온 문항의 주제 (화면에 "○○ 질문에 나오는 용어"로 표시)


class StartResult(BaseModel):
    action: Literal["start"] = "start"
    session_id: str
    track: Track
    track_label: str
    total: int
    index: int
    question: QuestionView
    answers_left_today: int  # 오늘 남은 답변 수 (설계서 §14)
    study_terms: list[StudyTermView] = []
    retry_of: Optional[RetryInfo] = None  # 다시 풀기일 때만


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
    answers_left_today: int = 0  # 오늘 남은 답변 수 (설계서 §14)
    compare: Optional[CompareView] = None  # 다시 풀기 세션에서만 (설계서 §24)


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


class ResumeResult(BaseModel):
    """저장된 상태 (설계서 §22-3). state에 따라 question·card·summary 중 하나만 채웁니다."""

    action: Literal["resume"] = "resume"
    state: Literal["question", "card", "finished"]
    session_id: str
    track: Track
    track_label: str
    total: int
    index: int
    question: Optional[QuestionView] = None  # state=question: 현재 문항 (아직 답 없음)
    card: Optional[ScoreCard] = None  # state=card: 현재 문항 점수 카드 (꼬리질문 답·건너뜀 반영)
    summary: Optional[Summary] = None  # state=finished
    # state=card: 이미 저장된 내 답 원문 (설계서 §23-4). 이어 하기 카드의 '내 답변 보기'·근거 문장 표시에 씁니다.
    answer_text: Optional[str] = None
    followup_answer_text: Optional[str] = None  # 꼬리질문에 답했을 때만 (건너뛰었거나 아직이면 없음)
    answers_left_today: int
    study_terms: list[StudyTermView] = []
    retry_of: Optional[RetryInfo] = None  # 다시 풀기 세션이면 (머리의 "지난번 N점"을 다시 그림)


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
    fixed: bool = False  # 그 질문의 가장 최근 답에서 이 포인트를 다룸 (횟수는 그대로, 설계서 §24-5)


class RecentSession(BaseModel):
    date: str
    track: Track
    track_label: str
    average: int
    answered: int
    retry: bool = False  # 다시 풀기(1문항) 세션


class ReportResult(BaseModel):
    action: Literal["report"] = "report"
    session_count: int
    by_track: list[TrackStat]
    weak_points: list[WeakPoint]
    recent: list[RecentSession]
    code_mistakes: list["CodeMistake"] = []  # 코드 점검에서 자주 나온 실수 Top 3 (설계서 §13-9)


# ---------- 4. 코드 점검 응답 (설계서 §13-6) ----------
class LinkedQuestion(BaseModel):
    """'이 개념 연습하기' 버튼이 가리키는 면접 질문. 연결은 코드의 표(review_rules)가 정합니다."""

    question_id: str
    point_id: str
    track: Track
    question: str
    point_label: str


class FindingView(BaseModel):
    """확정 지적: 규칙 검사가 찾은 것. 설명 문장은 코드에 고정된 문장입니다."""

    rule_id: str
    severity: str
    severity_label: str
    category: str
    spans: list[tuple[int, int]]  # 걸린 곳들 (시작 줄, 끝 줄)
    count: int
    title: str
    impact: str
    direction: str
    example: str
    tailored: str  # AI가 붙인 맞춤 설명 한 줄. AI가 실패했거나 없으면 빈 문자열
    linked_question: Optional[LinkedQuestion]
    terms: list[TermView]


class OpinionView(BaseModel):
    category: str
    category_label: str
    severity: str  # AI 의견은 should·note만
    severity_label: str
    span: tuple[int, int]
    title: str
    impact: str
    direction: str
    example: str
    linked_question: Optional[LinkedQuestion]
    terms: list[TermView]


class SelfReviewView(BaseModel):
    line: int
    note: str
    status: Literal["matched", "observation"]  # matched = 확정 지적과 같은 곳 (코드가 판정)
    rule_id: Optional[str]
    verdict: Optional[str]  # AI 의견: reason_ok / reason_differs / valid / fine. AI가 없으면 None
    opinion: str


class SyntaxErrorView(BaseModel):
    line: int
    message: str


class CheckView(BaseModel):
    """자동 검사가 확인한 항목 하나 (설계서 §15). found가 0이면 '발견 안 됨'으로 표시합니다."""
    rule_id: str
    label: str
    found: int  # 걸린 곳 수


class OutlineItem(BaseModel):
    """코드 지도 한 칸 (설계서 §17). notes는 확정 지적이 아닌 '참고' 표시입니다(길어요·깊어요)."""

    name: str
    kind: Literal["function", "class", "method"]
    start: int
    end: int
    length: int
    depth: int
    finding_count: int
    notes: list[str] = []


class ReviewResult(BaseModel):
    action: Literal["review"] = "review"
    review_id: Optional[str] = None  # 하루 제한에 걸렸거나 문법 오류면 None (기록을 만들지 않음)
    language: Language
    limited: Optional[Literal["user", "global"]] = None
    syntax_error: Optional[SyntaxErrorView] = None
    findings: list[FindingView] = []
    # 그 언어의 자동 검사 항목 전체. '찾은 게 없다'가 '아무것도 안 봤다'로 읽히지 않게 확인 범위를 함께 보여 줍니다.
    # 문법 오류나 하루 제한으로 검사를 못 했으면 빈 목록입니다.
    checks: list[CheckView] = []
    # 1단계 응답에서 참이면 화면이 이어서 review_ai를 부릅니다. 한도에 걸렸으면 거짓(규칙 결과만 보여 줌).
    ai_pending: bool = False
    # 코드 지도 (설계서 §17). JavaScript는 정규식으로 찾은 대략적인 구분이라 outline_exact가 거짓입니다.
    outline: list[OutlineItem] = []
    outline_exact: bool = True
    # 전문이 AI 상한(200줄·6,000자)을 넘으면 needs_range가 참이고, 화면이 범위를 고르게 합니다.
    # suggested_range는 처음에 골라 둘 범위 (확정 지적이 가장 무거운 함수). 짧은 코드는 전체입니다.
    needs_range: bool = False
    suggested_range: Optional[tuple[int, int]] = None
    ai_opinions: list[OpinionView] = []
    ai_available: bool = False  # AI 의견을 받았는지. False면 화면이 "AI 의견을 불러오지 못했어요"
    self_review_used: bool = False
    self_review: list[SelfReviewView] = []
    missed: list[str] = []  # 확정 지적인데 먼저 짚지 않은 규칙 id (먼저 짚어 보기를 했을 때만)
    remaining_today: int
    rechecks_left: int = 0


class ReviewAIResult(BaseModel):
    """2단계 응답 (설계서 §16). 화면은 1단계 결과에 이 값들을 덮어씁니다.

    ai_available이 거짓이면(AI 실패·한도) 1단계 결과를 그대로 두고 안내만 띄웁니다.
    """

    action: Literal["review_ai"] = "review_ai"
    review_id: str
    range: tuple[int, int]  # AI가 본 범위
    ai_available: bool = False
    limited: Optional[Literal["user", "global"]] = None
    findings: list[FindingView] = []  # 맞춤 설명(tailored)이 채워진 확정 지적 (범위 안만 설명이 붙음)
    ai_opinions: list[OpinionView] = []
    # 먼저 짚어 보기 결과는 AI가 실패해도 채웁니다('같은 곳' 판정은 코드가 하므로). AI 피드백만 비어 있습니다.
    self_review_used: bool = False
    self_review: list[SelfReviewView] = []
    missed: list[str] = []  # 범위 안 확정 지적 중 먼저 짚지 않은 규칙 id
    remaining_today: int


class ResolvedView(BaseModel):
    rule_id: str
    title: str
    before: int


class RemainingView(BaseModel):
    rule_id: str
    title: str
    before: int
    after: int
    spans: list[tuple[int, int]]


class RecheckResult(BaseModel):
    action: Literal["recheck"] = "recheck"
    review_id: str
    syntax_error: Optional[SyntaxErrorView] = None
    resolved: list[ResolvedView] = []
    remaining: list[RemainingView] = []
    new: list[FindingView] = []
    rechecks_left: int


class CodeMistake(BaseModel):
    rule_id: str
    title: str
    severity: str
    count: int  # 이 실수가 나온 점검 횟수
    self_found_rate: Optional[int]  # 먼저 짚어 보기를 한 점검 중 직접 짚은 비율(%). 해당 점검이 없으면 None
    resolved_rate: int  # 다시 확인에서 해결한 비율(%)
    linked_question: Optional[LinkedQuestion]


ReportResult.model_rebuild()
