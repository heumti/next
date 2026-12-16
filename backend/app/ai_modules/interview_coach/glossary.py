"""용어 사전 (설계서 §11).

왜 AI 챗봇이 아니라 고정된 사전인가: 상황 질문에는 ORM·포트·Postman처럼 '질문을 이해하는 데 필요한 말'이
나옵니다. 이 말을 몰라 못 답하면 측정하려던 개념이 아니라 배경지식을 재게 됩니다. 반대로 질문이 묻는 개념이나
채점 단어를 풀어 주면 정답을 알려 주는 셈입니다. 그래서 설명은 코드에 고정하고, 무엇을 언제 보여 줄지는
scoring.visible_terms가 정합니다. AI를 쓰지 않으므로 비용·오답·Mock 처리 문제가 없습니다.

설명(short)을 고치면 test_interview_coach.py의 누출 전수 검사가 채점 단어를 흘리는지 다시 확인합니다.
"""

import re
from dataclasses import dataclass


@dataclass(frozen=True)
class Term:
    id: str
    word: str  # 화면에 보이는 대표 표기
    short: str  # 1~2문장 설명. 답하기 전에 보이는 질문의 채점 단어를 담지 않음 (테스트로 고정)
    aliases: tuple[str, ...] = ()  # 질문 문장에서 같은 용어로 찾을 다른 표기

    @property
    def names(self) -> tuple[str, ...]:
        return (self.word, *self.aliases)


def T(tid: str, word: str, short: str, *aliases: str) -> Term:
    return Term(tid, word, short, aliases)


GLOSSARY_TERMS: tuple[Term, ...] = (
    # ---------------- AI 서비스 개발 ----------------
    T("llm", "LLM", "아주 많은 글을 바탕으로, 앞 문장에 이어질 말을 예측해 문장을 만들어 내는 AI 모델입니다. ChatGPT 같은 서비스의 바탕이 됩니다.", "대규모 언어 모델"),
    T("api", "API", "소프트웨어끼리 정해진 약속에 따라 요청을 보내고 응답을 받는 창구입니다. 'LLM API'는 우리 코드가 AI 모델에 글을 보내고 답을 받는 통로입니다."),
    T("prompt", "프롬프트", "AI 모델에 보내는 입력 글 전체입니다. 입력한 질문뿐 아니라 서비스가 미리 붙여 두는 안내 문장도 함께 들어갑니다."),
    T("turn", "턴", "대화에서 한 번 주고받는 차례입니다. 사용자가 한 번 말하고 챗봇이 한 번 답하면 한 턴입니다."),
    T("wiki", "위키", "여러 사람이 함께 쓰고 고치는 웹 문서 모음입니다. 회사 위키는 업무 방법과 규정을 모아 둔 사내 문서 사이트입니다."),
    T("codebase", "코드베이스", "한 서비스나 제품을 이루는 소스 코드 전체를 말합니다."),
    T("frontend", "프론트엔드", "사용자가 직접 보고 누르는 화면 부분을 만드는 코드입니다."),
    T("db", "DB", "데이터를 정리해 담아 두고 필요할 때 꺼내 쓰는 곳입니다.", "데이터베이스"),  # §28: "저장소"는 be-secret 채점 단어라 피함
    T("qna", "Q&A", "질문과 답변(Question & Answer)을 줄인 말입니다."),
    T("quarter", "분기", "1년을 석 달씩 넷으로 나눈 기간입니다. '분기마다 바뀐다'는 석 달에 한 번꼴로 바뀐다는 뜻입니다."),
    T("insurance-terms", "약관", "보험 상품이 무엇을 어떤 경우에 보장하는지 적은 공식 문서입니다."),
    T("hallucination", "환각", "LLM이 사실이 아니거나 근거 없는 내용을 그럴듯하게 지어내 답하는 현상입니다."),
    T("prompt-injection", "프롬프트 인젝션", "사용자 입력이나 문서 안에 숨긴 문장으로, AI가 원래 지시를 어기고 공격자가 원하는 일을 하게 만드는 공격입니다."),
    T("rag", "RAG", "질문과 관련된 문서를 먼저 찾아 프롬프트에 함께 넣고, 그 내용을 바탕으로 답을 만들게 하는 방식입니다.", "검색 증강 생성"),
    T("finetune", "파인튜닝", "이미 학습된 모델을 우리 데이터로 추가 학습시켜 말투나 출력 형식을 맞추는 방법입니다."),
    T("function-calling", "함수 호출", "모델이 '어떤 함수를 어떤 값으로 부를지' 제안하면, 서버 코드가 실제로 실행하고 결과를 모델에 돌려주는 기능입니다.", "도구 사용"),
    # ---------------- 백엔드 ----------------
    T("sql", "SQL", "데이터베이스에 데이터를 묻거나 저장·수정할 때 쓰는 언어입니다."),
    T("query", "쿼리", "데이터베이스에 보내는 요청 한 건입니다. 보통 SQL로 씁니다."),
    T("table", "테이블", "데이터베이스에서 같은 종류의 데이터를 행과 열로 정리해 둔 표입니다."),
    T("column", "컬럼", "테이블의 세로 칸(열)입니다. 회원 테이블이라면 이메일·이름·나이가 각각 컬럼입니다."),
    T("orm", "ORM", "데이터베이스 표의 행을 코드의 객체처럼 다루게 해 주는 도구입니다. SQL을 직접 쓰지 않고 파이썬·자바 코드로 데이터를 읽고 씁니다."),
    T("rest", "REST", "웹 주소와 HTTP 방식으로 기능을 나눠 API를 설계하는 대표적인 관례입니다.", "REST API"),
    T("body", "본문", "요청이나 메일에서 머리 정보를 뺀 실제 내용 부분입니다(body)."),
    T("string", "문자열", "글자를 이어 놓은 값입니다. 코드에서는 따옴표로 감싼 텍스트입니다."),
    T("fastapi", "FastAPI", "파이썬으로 웹 API 서버를 만드는 프레임워크입니다. 주소마다 요청을 처리할 함수를 연결합니다."),
    T("requests", "requests", "파이썬에서 다른 서버로 HTTP 요청을 보낼 때 많이 쓰는 라이브러리입니다."),
    T("library", "라이브러리", "자주 쓰는 기능을 미리 만들어 묶어 둔 코드로, 가져다 쓰기만 하면 됩니다."),
    T("main", "main", "팀이 함께 쓰는 기준 코드의 이름입니다. 보통 실제로 배포되는 코드가 여기에 있습니다."),
    T("push", "push", "내 컴퓨터에서 기록한 변경 사항을 팀이 함께 쓰는 원격 저장소로 올리는 Git 명령입니다."),
    T("repository", "저장소", "코드와 그 변경 이력을 함께 보관하는 곳입니다(repository). 팀 저장소는 보통 GitHub 같은 사이트에 둡니다."),
    T("deploy", "배포", "만든 코드를 실제 사용자가 쓰는 서버에 올려 반영하는 일입니다."),
    T("transaction", "트랜잭션", "여러 DB 작업을 하나로 묶어, 모두 성공하거나 하나라도 실패하면 전부 되돌리게 하는 작업 단위입니다."),
    T("status-code", "상태 코드", "HTTP 응답에 붙는 세 자리 숫자로, 요청이 성공했는지와 왜 실패했는지를 알려 줍니다."),
    T("index", "인덱스", "책 뒤의 찾아보기처럼, 특정 컬럼 값으로 행을 빨리 찾도록 DB가 따로 만들어 두는 자료 구조입니다."),
    T("session", "세션", "로그인 상태를 서버가 저장해 두고, 브라우저에는 그 기록을 찾을 번호(세션 ID)만 쿠키로 주는 방식입니다."),
    T("jwt", "JWT", "사용자 정보와 만료 시간을 담고 서버가 서명한 토큰입니다. 서버가 따로 저장하지 않아도 서명으로 진짜인지 확인할 수 있습니다."),
    T("n-plus-1", "N+1", "목록을 1번 조회한 뒤 항목마다 관련 데이터를 다시 조회해, 쿼리가 N번 더 실행되는 문제입니다."),
    T("cache", "캐시", "자주 쓰는 데이터를 빠른 저장소에 복사해 두고, 원본 대신 꺼내 쓰는 방법입니다."),
    T("async", "비동기", "기다리는 동안 다른 일을 처리할 수 있도록, 오래 걸리는 작업의 결과를 나중에 받아 이어 가는 실행 방식입니다.", "async"),
    T("process", "프로세스", "실행 중인 프로그램 하나입니다. 운영체제가 프로세스마다 따로 메모리 공간을 줍니다."),
    T("thread", "스레드", "한 프로세스 안에서 실제로 일을 수행하는 실행 흐름입니다. 같은 프로세스의 스레드끼리는 메모리를 함께 씁니다."),
    T("git", "Git", "코드의 변경 이력을 기록하고, 여러 사람이 각자 고친 내용을 합칠 수 있게 해 주는 버전 관리 도구입니다."),
    T("unit-test", "단위 테스트", "함수 하나처럼 작은 부분만 떼어 내 예상대로 동작하는지 확인하는 테스트입니다."),
    T("integration-test", "통합 테스트", "DB·API 등 여러 부분을 실제로 연결한 상태에서 함께 잘 동작하는지 확인하는 테스트입니다."),
    # ---------------- 프론트엔드 ----------------
    T("react", "React", "화면을 작은 부품(컴포넌트)으로 나눠 만드는 자바스크립트 라이브러리입니다."),
    T("component", "컴포넌트", "화면을 이루는 재사용 가능한 부품입니다. 버튼, 목록처럼 나눠 만든 뒤 조립합니다."),
    T("rendering", "렌더링", "데이터를 바탕으로 화면을 그려 내는 일입니다."),
    T("url", "URL", "웹 페이지나 파일의 위치를 나타내는 주소입니다. 주소창에 입력하는 글자 전체를 말합니다."),
    T("javascript", "자바스크립트", "웹 브라우저 안에서 동작하며 화면을 움직이게 하는 프로그래밍 언어입니다."),
    T("single-thread", "싱글 스레드", "일을 처리하는 실행 흐름이 하나뿐이라, 한 번에 한 가지 코드만 실행하는 구조입니다."),
    T("fetch", "fetch", "자바스크립트에서 서버에 HTTP 요청을 보내는 기본 함수입니다."),
    T("settimeout", "setTimeout", "정해 둔 시간이 지난 뒤 함수를 한 번 실행하도록 예약하는 자바스크립트 함수입니다."),
    T("then", "then", "Promise 뒤에 이어서 할 일을 붙이는 메서드입니다."),
    T("map", "map", "배열의 각 항목에 같은 함수를 적용해 새 배열을 만드는 자바스크립트 메서드입니다."),
    T("local", "로컬", "인터넷에 올리기 전, 내 컴퓨터 안에서 실행하는 환경을 말합니다."),
    T("port", "포트", "한 컴퓨터 안에서 실행 중인 프로그램을 구분하는 번호입니다. 개발할 때는 화면 서버 5173, API 서버 8000처럼 나눠 씁니다."),
    T("console", "콘솔", "개발자 도구 안에서 오류와 로그 메시지를 보여 주는 창입니다."),
    T("postman", "Postman", "브라우저 없이 서버에 HTTP 요청을 직접 보내 응답을 확인하는 테스트 도구입니다."),
    T("login-token", "로그인 토큰", "로그인에 성공한 사용자에게 서버가 발급하는 값으로, 이후 요청에서 본인임을 증명할 때 씁니다."),
    T("chart-library", "차트 라이브러리", "그래프를 그리는 기능을 모아 둔 외부 코드 묶음입니다."),
    T("dashboard", "대시보드", "여러 숫자와 그래프를 한 화면에 모아 보여 주는 관리 화면입니다."),
    T("state", "state", "컴포넌트가 스스로 가지고 있다가, 바뀌면 화면을 다시 그리게 하는 값입니다."),
    T("props", "props", "부모 컴포넌트가 자식 컴포넌트에 넘겨주는 값입니다. 받은 쪽에서는 읽기만 합니다."),
    T("use-effect", "useEffect", "화면을 그린 뒤에 데이터 요청이나 구독 같은 바깥 작업을 실행하도록 등록하는 React 훅입니다."),
    T("deps-array", "의존성 배열", "useEffect의 두 번째 인자로, 이 배열 안의 값이 바뀔 때만 작업을 다시 실행하게 합니다."),
    T("key", "key", "목록의 각 항목을 구분하는 고유한 값입니다. React가 어떤 항목이 바뀌었는지 알아보는 데 씁니다."),
    T("cors", "CORS", "다른 출처(도메인·포트)의 서버에 요청할 때, 그 서버가 허락했는지 브라우저가 확인하는 규칙입니다."),
    T("xss", "XSS", "공격자가 남의 화면에 악성 스크립트를 넣어 실행되게 하는 공격입니다."),
    T("cookie", "쿠키", "브라우저가 저장해 두었다가 같은 서버에 요청할 때마다 자동으로 함께 보내는 작은 데이터입니다."),
    T("local-storage", "localStorage", "브라우저에 저장하는 키-값 저장소로, 창을 닫아도 지울 때까지 남습니다."),
    T("session-storage", "sessionStorage", "localStorage와 비슷하지만 그 탭을 닫으면 지워지는 저장소입니다."),
    T("promise", "Promise", "지금은 없지만 나중에 생길 결과를 담는 자바스크립트 객체입니다."),
    T("async-await", "async/await", "Promise를 기다리는 코드를 위에서 아래로 읽히는 문법으로 쓰게 해 주는 자바스크립트 키워드입니다."),
    T("csr", "CSR", "브라우저가 빈 HTML과 자바스크립트를 받아 화면을 직접 그리는 방식입니다.", "클라이언트 렌더링"),
    T("ssr", "SSR", "서버가 화면을 HTML로 다 만들어 보내는 방식입니다.", "서버 렌더링"),
    # ---------------- 코드 점검 탭 (설계서 §13-10) ----------------
    # 코드 점검 설명 문장(review_rules)에 나오는 용어. 면접 질문에도 나오면 §11-4 숨김 규칙이 그대로 적용됩니다.
    T("sql-injection", "SQL 인젝션", "입력값에 SQL 명령 조각을 섞어 넣어, 프로그램이 의도하지 않은 DB 명령을 실행하게 만드는 공격입니다."),
    T("param-binding", "파라미터 바인딩", "SQL 문장에는 자리 표시만 두고 값은 따로 넘겨, 값이 명령으로 해석되지 않게 하는 방법입니다."),
    T("hardcoding", "하드코딩", "바뀔 수 있는 값이나 비밀 값을 설정이 아니라 코드 안에 직접 적어 두는 것입니다."),
    T("env-var", "환경 변수", "코드 밖(서버 설정)에 두고 프로그램이 실행될 때 읽어 오는 값입니다. 비밀 키를 코드에서 빼낼 때 씁니다."),
    T("timeout", "타임아웃", "응답을 기다리는 최대 시간입니다. 이 시간이 지나면 기다리기를 멈추고 오류로 처리합니다.", "timeout"),
    T("eval", "eval", "문자열을 받아 그 내용을 코드로 실행하는 함수입니다."),
    T("swallow-exception", "예외 삼키기", "오류를 잡아 놓고 아무 처리도 하지 않아, 오류가 났다는 사실 자체가 사라지게 만드는 것입니다."),
    T("mutable-default", "가변 기본값", "함수 기본값으로 리스트·딕셔너리처럼 내용이 바뀌는 값을 쓰는 것입니다. 여러 호출이 같은 값을 나눠 쓰게 됩니다."),
    T("httponly", "HttpOnly", "쿠키에 붙이는 설정으로, 자바스크립트가 그 쿠키를 읽지 못하게 막습니다."),
    # 설계서 §28 새 질문의 개념 용어
    T("embedding", "임베딩", "글이나 이미지를 컴퓨터가 서로 견줄 수 있는 값의 목록으로 바꾼 것입니다."),
    T("streaming", "스트리밍", "데이터를 다 만든 뒤 한꺼번에 보내지 않고, 만들어지는 대로 이어서 보내는 방식입니다."),
    T("agent", "에이전트", "목표를 받으면 할 일을 스스로 나누고, 필요한 도구를 골라 쓰면서 여러 단계를 이어 가는 AI 프로그램입니다."),
    T("accessibility", "웹 접근성", "장애가 있거나 다른 환경에 있는 사람도 웹을 똑같이 쓸 수 있게 만드는 것입니다.", "접근성"),
    T("typescript", "타입스크립트", "자바스크립트에 변수·함수가 받을 값의 종류(타입)를 적을 수 있게 넓힌 언어입니다.", "TypeScript"),
)

GLOSSARY: dict[str, Term] = {t.id: t for t in GLOSSARY_TERMS}

# 질문이 묻는 개념. 그 질문에서는 답하기 전에 숨기고 채점 뒤에 보여 줍니다 (설계서 §11-3).
# 자동 규칙으로는 구분이 안 됩니다: be-n-plus-1 질문에는 ORM과 N+1이 모두 나오지만 ORM은 배경이고 N+1이 정답 개념입니다.
# 개념이 일반 단어(예: ai-cost의 "비용과 응답 속도")라 사전 용어가 아니면 넣지 않습니다.
CORE_TERMS: dict[str, tuple[str, ...]] = {
    "ai-hallucination": ("hallucination",),
    "ai-prompt-injection": ("prompt-injection",),
    "ai-rag": ("rag",),
    "ai-function-calling": ("function-calling",),
    "ai-prompt-design": ("prompt",),
    "ai-finetune-vs-rag": ("finetune", "rag"),
    "be-transaction": ("transaction",),
    "be-status-code": ("status-code",),
    "be-index": ("index",),
    "be-auth": ("session", "jwt"),
    "be-n-plus-1": ("n-plus-1",),
    "be-cache": ("cache",),
    "be-async": ("async",),
    "be-rest": ("rest",),
    "be-process-thread": ("process", "thread"),
    "be-git": ("git",),
    "be-testing": ("unit-test", "integration-test"),
    "fe-state-props": ("state", "props"),
    "fe-effect": ("use-effect", "deps-array"),
    "fe-key": ("key",),
    "fe-cors": ("cors",),
    "fe-xss": ("xss",),
    "fe-storage": ("cookie", "local-storage", "session-storage"),
    "fe-async": ("promise", "async-await"),
    "fe-ssr-csr": ("csr", "ssr"),
    "ai-embedding": ("embedding",),
    "ai-streaming": ("streaming",),
    "ai-agent": ("agent",),
    "fe-a11y": ("accessibility",),
    "fe-typescript": ("typescript",),
}

_ASCII = re.compile(r"[A-Za-z0-9&+./\- ]+")


def appears(name: str, text: str) -> bool:
    """용어 표기(name)가 문장(text)에 '낱말로' 나오는지.

    - 영문: 앞뒤가 영문자가 아니어야 합니다. 그냥 포함 여부로 찾으면 RAG가 storage 안에서, key가 keyboard 안에서 잡힙니다.
    - 한글: 앞 글자가 한글이 아니어야 합니다. "턴"이 "패턴" 안에서 잡히지 않게 하려는 것입니다.
      뒤에는 조사("프롬프트에", "캐시를")가 붙으므로 뒤쪽은 보지 않습니다.
    """
    return _match(name, text) is not None


def _match(name: str, text: str):
    if _ASCII.fullmatch(name):
        return re.search(rf"(?<![A-Za-z]){re.escape(name)}(?![A-Za-z])", text, re.IGNORECASE)
    return re.search(rf"(?<![가-힣]){re.escape(name)}", text)


def surfaces(term: Term, text: str) -> list[str]:
    """문장에 실제로 쓰인 표기들 ("REST API", "Async" 등). 화면이 이 글자에 밑줄을 긋습니다."""
    found = []
    for name in term.names:
        m = _match(name, text)
        if m and m.group(0) not in found:
            found.append(m.group(0))
    return found


def find_terms(text: str) -> list[Term]:
    """문장에 나오는 사전 용어를 사전 순서대로 돌려줍니다."""
    return [t for t in GLOSSARY_TERMS if any(appears(n, text) for n in t.names)]
