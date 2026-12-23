from pydantic import BaseModel


class IdeaRequest(BaseModel):
    idea: str


# AI Tutor 대화 한 줄 (앞 대화를 기억하게 해 줘요)
class ChatTurn(BaseModel):
    sender: str = "user"                  # user(나) / ai(AI Tutor)
    text: str = ""


class ChatRequest(BaseModel):
    message: str
    current_idea: str = ""
    project_id: int | None = None         # 질문할 기획서 (화면이 정해서 보내요. 질문에 제목이 있으면 서버가 다시 찾아요)
    open_id: int | None = None            # 지금 화면에 열려 있는 기획서 (대화로 고치는 건 이 기획서만 돼요)
    history: list[ChatTurn] = []          # 앞 대화 (서버가 최근 10줄만 써요)


# AI Tutor 저장된 말풍선 한 개 (이전 대화 목록에서 다시 열 때 그대로 보여 줘요)
class SavedMsg(BaseModel):
    sender: str = "ai"                    # user(나) / ai(AI Tutor)
    text: str = ""
    tag: str = ""                         # 어느 기획서 얘기인지 (말풍선 위 작은 이름표)
    plain: bool = False                   # True 면 안내 말풍선 (AI 가 기억하지 않아요)
    kind: str = ""                        # 카드 종류 (나중에 방향 후보·예상 질문 같은 카드에 써요)
    data: dict | list | None = None       # 카드에 들어가는 내용


# AI Tutor 대화 저장 (id 가 없으면 새 대화, 있으면 그 대화를 덮어써요)
class ChatSave(BaseModel):
    id: int | None = None
    project_id: int | None = None
    title: str = ""
    messages: list[SavedMsg] = []


# 담당자 문서: 담당자 한 명
class TeamMember(BaseModel):
    name: str = ""                        # 이름
    dept: str = ""                        # 부서
    rank: str = ""                        # 직책
    role: str = ""                        # 역할
    task: str = ""                        # 맡은 업무
    phone: str = ""                       # 연락처


# 담당자 문서: 역할 분담표 한 줄 (cells 는 담당자 순서대로 칸 글자)
class RoleRow(BaseModel):
    task: str = ""                        # 업무
    cells: list[str] = []


# 담당자 문서: 소통 계획 한 줄
class CommRow(BaseModel):
    kind: str = ""                        # 구분
    cycle: str = ""                       # 주기
    target: str = ""                      # 대상
    content: str = ""                     # 내용


# 기획서를 직접 고칠 때 받는 틀 (고친 칸만 보내도 돼요)
class ProjectUpdate(BaseModel):
    title: str | None = None              # 기획서 제목
    overview: str | None = None
    market_analysis: str | None = None
    schedule: str | None = None
    expected_effect: str | None = None
    # 문서 정보 (한 장 문서 화면에서 직접 입력)
    company: str | None = None            # 회사명
    dept: str | None = None               # 작성부서
    author: str | None = None             # 작성자
    approvers: list[str] | None = None    # 결재란 직책들
    summary: dict[str, str] | None = None # 현황 분석 핵심 요약 {goal, effect, period}
    doc_no: str | None = None             # 기획 노트 문서번호 (비우면 자동 번호)
    ana_doc_no: str | None = None         # 현황 분석 문서번호 (비우면 자동 번호)
    written: str | None = None            # 작성일 (YYYY-MM-DD)
    # 추진 일정 문서
    sch_doc_no: str | None = None         # 추진 일정 문서번호 (비우면 자동 번호)
    sch_start: str | None = None          # 시작일 (YYYY-MM-DD, 비우면 날짜 표시 없음)
    sch_end: str | None = None            # 종료일 (YYYY-MM-DD, 비우면 마지막 주차로 자동 계산)
    sch_status: list[str] | None = None   # 줄별 진행 상태 (todo / doing / done), 일정 줄 순서대로
    # 담당자 문서 (추진 체계)
    team_doc_no: str | None = None        # 담당자 문서번호 (비우면 자동 번호)
    team_members: list[TeamMember] | None = None   # 담당자 명단
    team_assign: list[str] | None = None  # 일정 줄마다 맡은 담당자 이름 (일정 줄 순서대로)
    team_rr: list[RoleRow] | None = None  # 역할 분담표
    team_comm: list[CommRow] | None = None         # 소통 계획
    # 문서 모양 (항목 이름·순서·번호 모양·결재란 등). {"sch": {...}} 처럼 문서 종류별로 보내요. 빈 {} 를 보내면 그 문서는 기본 모양으로 돌아가요
    layouts: dict | None = None


# AI 다듬기: 고칠 글 한 칸
class PolishItem(BaseModel):
    key: str                              # 어느 칸인지 구분하는 이름 (화면이 정해서 보내요)
    text: str                             # 다듬을 글


# AI 다듬기 요청 (여러 칸을 한 번에 보내요)
class PolishRequest(BaseModel):
    methods: list[str]                    # spelling(맞춤법) / spacing(띄어쓰기) / style(문장 다듬기)
    items: list[PolishItem]


class SignupRequest(BaseModel):
    name: str
    email: str
    password: str


class LoginRequest(BaseModel):
    email: str
    password: str


class ProfileRequest(BaseModel):
    name: str


class PasswordRequest(BaseModel):
    current_password: str
    new_password: str