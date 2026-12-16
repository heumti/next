"""코드 점검 탭의 규칙 검사 (설계서 §13-4). AI를 쓰지 않는 순수 함수만 둡니다.

왜 AI가 아니라 규칙인가: 이 서비스의 원칙은 '판정은 코드, AI는 설명'입니다. 코드 점검에는 점수가 없지만
"이 줄은 확실히 문제"라고 말하는 확정 지적만큼은 매번 같은 결과가 나와야 합니다(Mock 모드에서도 똑같이 동작).
대원칙은 '잘못 잡느니 놓친다'입니다. 애매한 것은 여기서 잡지 않고 AI 의견으로 넘깁니다.

- Python: 표준 라이브러리 ast로 코드를 '구조'로 읽습니다. 글자 검색과 달리 주석·문자열 안의 단어에 속지 않습니다.
- JavaScript·JSX: 파서 라이브러리를 늘리지 않으려고 정규식을 씁니다. 대신 먼저 주석과 문자열 내용을 지워
  (같은 길이의 공백으로 바꿔 줄 번호·위치를 그대로 둠) 주석 속 'eval(' 같은 글자에 속지 않게 합니다.
"""

import ast
import re
from dataclasses import dataclass, field
from typing import Literal, Optional

Language = Literal["python", "javascript"]
Severity = Literal["must", "should", "note"]  # 꼭 고치기 / 고치면 좋음 / 참고
SEVERITY_ORDER = {"must": 0, "should": 1, "note": 2}
SEVERITY_LABELS = {"must": "꼭 고치기", "should": "고치면 좋음", "note": "참고"}


@dataclass(frozen=True)
class Rule:
    id: str
    language: Language
    severity: Severity
    category: str  # AI 의견과 같은 칸에 놓을지 판단하는 분류 (AI_CATEGORIES의 키)
    label: str  # 짧은 이름. 결과 화면의 '확인한 항목' 목록에 씀 (title은 문제 서술형이라 '통과' 표시에 어색함)
    title: str  # 1. 무엇이 문제인가
    impact: str  # 2. 그러면 무슨 일이 생기나
    direction: str  # 3. 고치는 방향 (화면에서 눌러야 열림)
    example: str  # 4. 예시 2~3줄 (화면에서 눌러야 열림)


# AI 의견이 고를 수 있는 분류와, 이어서 연습할 면접 질문(질문 id, 포인트 id).
# AI가 이 목록 밖의 분류를 보내면 그 의견은 버립니다. 연결은 AI가 아니라 이 표가 정합니다.
AI_CATEGORIES: dict[str, tuple[str, Optional[tuple[str, str]]]] = {
    "injection": ("입력이 코드로 실행될 위험", ("be-validation", "injection")),
    "secret": ("비밀 값 노출", ("be-secret", "not_in_code")),  # §28: 비밀 값 관리 질문이 생겨 옮김
    "input-validation": ("입력 검증", ("be-validation", "never_trust")),
    "timeout": ("기다림 상한", ("ai-failure", "timeout")),
    "xss": ("화면 스크립트 삽입", ("fe-xss", "dangerous")),
    "storage": ("브라우저 저장소", ("fe-storage", "security")),
    "effect": ("useEffect 사용", ("fe-effect", "deps")),
    "n-plus-1": ("반복 조회(N+1)", ("be-n-plus-1", "definition")),
    "list-key": ("목록 key", ("fe-key", "identity")),
    "resource": ("자원 정리(연결·파일 닫기)", None),
    "error-handling": ("오류 처리", ("be-error-logging", "no_swallow")),  # §28: 오류 처리·로그 질문이 생겨 연결
    "bug-risk": ("버그 위험", None),
    "performance": ("성능", None),
    "readability": ("읽기 쉬움", None),
    "structure": ("구조", None),
}

R = Rule
RULES: tuple[Rule, ...] = (
    # ---------------- Python ----------------
    R("py-sql-concat", "python", "must", "injection", "SQL 문장 이어 붙이기",
      "SQL 문장을 입력값으로 이어 붙여 만들고 있어요",
      "입력 칸에 SQL 조각을 넣으면 그대로 명령으로 실행돼, 남의 데이터를 읽거나 지울 수 있어요(SQL 인젝션).",
      "값은 SQL 문장에 직접 넣지 말고, 자리 표시(?, %s)를 둔 뒤 execute의 두 번째 인자로 따로 넘기세요(파라미터 바인딩).",
      'cur.execute("SELECT * FROM users WHERE name = ?", (name,))'),
    R("py-eval", "python", "must", "injection", "eval·exec로 문자열 실행",
      "eval·exec로 문자열을 코드로 실행하고 있어요",
      "그 문자열에 사용자 입력이 섞이면 누군가 내 서버에서 아무 코드나 실행할 수 있어요.",
      "숫자·목록 같은 값을 읽는 것이라면 int(), json.loads(), ast.literal_eval()처럼 '값만' 읽는 함수를 쓰세요.",
      "data = json.loads(text)  # eval(text) 대신"),
    R("py-hardcoded-secret", "python", "must", "secret", "비밀 키·비밀번호 하드코딩",
      "비밀 키·비밀번호를 코드에 직접 적어 두었어요(하드코딩)",
      "코드를 저장소에 올리거나 남에게 보여 주는 순간 키도 함께 퍼져, 다른 사람이 내 계정으로 접속하거나 요금을 쓸 수 있어요.",
      "키는 환경 변수나 .env 파일에서 읽고, .env는 .gitignore에 넣어 Git에 올리지 마세요. 이미 올렸다면 키를 새로 발급하세요.",
      'import os\napi_key = os.environ["OPENAI_API_KEY"]'),
    R("py-silent-except", "python", "must", "error-handling", "오류 삼키기(빈 except)",
      "오류를 잡고 아무것도 하지 않거나, 모든 오류를 한꺼번에 잡고 있어요(예외 삼키기)",
      "문제가 생겨도 조용히 넘어가서, 나중에 엉뚱한 곳에서 이상한 결과가 나오고 원인을 찾기 어려워져요.",
      "예상하는 오류 종류만 골라 잡고(except ValueError:), 잡았다면 기록(logging)을 남기거나 사용자에게 알리세요.",
      'except ValueError:\n    logger.warning("나이 값이 숫자가 아닙니다")\n    return None'),
    R("py-requests-no-timeout", "python", "should", "timeout", "외부 요청 타임아웃 누락",
      "외부 요청에 기다리는 시간 상한(타임아웃)이 없어요",
      "상대 서버가 응답하지 않으면 내 프로그램도 끝없이 기다리며 멈춰 있을 수 있어요.",
      "requests 호출마다 timeout=초를 넣고, 시간이 지나 생기는 오류(requests.Timeout)를 처리하세요.",
      "resp = requests.get(url, timeout=10)"),
    R("py-mutable-default", "python", "should", "bug-risk", "가변 기본값(빈 리스트·딕셔너리)",
      "함수 기본값으로 빈 리스트·딕셔너리를 쓰고 있어요(가변 기본값)",
      "이 기본값은 함수를 만들 때 딱 한 번 만들어져, 호출할 때마다 같은 목록에 값이 계속 쌓이는 버그가 생겨요.",
      "기본값은 None으로 두고, 함수 안에서 None이면 새 리스트를 만드세요.",
      "def add(item, items=None):\n    items = [] if items is None else items"),
    # ---------------- JavaScript·JSX ----------------
    R("js-inner-html", "javascript", "must", "xss", "HTML 문자열 그대로 넣기(innerHTML)",
      "HTML 문자열을 화면에 그대로 넣고 있어요",
      "그 문자열에 사용자 입력이 섞이면 <script> 같은 코드가 다른 사람 화면에서 실행될 수 있어요(XSS).",
      "글자만 보여 줄 거라면 textContent나 React의 {text}를 쓰세요. HTML이 꼭 필요하면 DOMPurify 같은 도구로 걸러서 넣으세요.",
      "el.textContent = userText; // innerHTML 대신"),
    R("js-eval", "javascript", "must", "injection", "eval·new Function으로 문자열 실행",
      "eval·new Function으로 문자열을 코드로 실행하고 있어요",
      "그 문자열에 사용자 입력이 섞이면 공격자가 원하는 코드가 그대로 실행될 수 있어요.",
      "값을 읽는 것이라면 JSON.parse()를 쓰세요. 문자열을 코드로 실행해야 하는 설계라면 구조를 다시 생각해 보세요.",
      "const data = JSON.parse(text); // eval(text) 대신"),
    R("js-hardcoded-secret", "javascript", "must", "secret", "비밀 키·비밀번호 하드코딩",
      "비밀 키·비밀번호를 코드에 직접 적어 두었어요(하드코딩)",
      "프론트엔드 코드는 브라우저로 그대로 내려가서, 누구나 개발자 도구로 키를 볼 수 있어요.",
      "비밀 키가 필요한 호출은 서버에서 하고, 브라우저는 우리 서버에만 요청하게 바꾸세요. 서버 코드라면 process.env에서 읽으세요.",
      "const apiKey = process.env.OPENAI_API_KEY; // 서버 코드에서만"),
    R("js-token-in-storage", "javascript", "should", "storage", "토큰을 localStorage에 저장",
      "로그인 토큰을 localStorage에 저장하고 있어요",
      "localStorage는 자바스크립트로 누구나 읽을 수 있어, 화면에 악성 스크립트가 한 번 들어오면 토큰을 훔쳐 갈 수 있어요.",
      "가능하면 서버가 HttpOnly 쿠키로 토큰을 주게 하세요. 어렵다면 XSS를 막는 출력 방식을 함께 점검하세요.",
      "// 서버 응답 헤더\nSet-Cookie: token=...; HttpOnly; Secure"),
    R("js-effect-no-deps", "javascript", "should", "effect", "useEffect 의존성 배열 누락",
      "useEffect에 의존성 배열이 없어요",
      "의존성 배열이 없으면 화면을 다시 그릴 때마다 매번 실행돼, 같은 요청이 계속 나가거나 무한 반복에 빠질 수 있어요.",
      "처음 한 번만 실행하려면 [], 어떤 값이 바뀔 때만 실행하려면 [그 값]을 두 번째 인자로 넣으세요.",
      "useEffect(() => {\n  loadUser(id);\n}, [id]);"),
)
RULE_BY_ID: dict[str, Rule] = {r.id: r for r in RULES}


def linked_question(rule_or_category: str) -> Optional[tuple[str, str]]:
    """규칙 id나 AI 분류에 연결된 면접 질문 (질문 id, 포인트 id)."""
    category = RULE_BY_ID[rule_or_category].category if rule_or_category in RULE_BY_ID else rule_or_category
    entry = AI_CATEGORIES.get(category)
    return entry[1] if entry else None


# ---------------- 결과 형식 ----------------
Span = tuple[int, int]  # (시작 줄, 끝 줄), 1부터


@dataclass
class Finding:
    rule: Rule
    spans: list[Span] = field(default_factory=list)  # 같은 규칙이 걸린 곳들 (화면에서 하나로 묶음)

    @property
    def count(self) -> int:
        return len(self.spans)

    def contains(self, line: int) -> bool:
        return any(s <= line <= e for s, e in self.spans)


@dataclass
class CheckResult:
    findings: list[Finding]
    syntax_error: Optional[tuple[int, str]] = None  # (줄, 메시지). Python만 판별


def split_lines(code: str) -> list[str]:
    """줄 번호 기준. 끝의 빈 줄은 세지 않습니다 (붙여 넣을 때 따라온 줄바꿈 때문에 줄 수가 달라지지 않게)."""
    return code.rstrip("\n").split("\n")


def check(language: Language, code: str) -> CheckResult:
    hits = _check_python(code) if language == "python" else _check_javascript(code)
    if isinstance(hits, CheckResult):  # 문법 오류
        return hits
    hits = [*hits, *_key_shape_hits(language, code)]
    grouped: dict[str, Finding] = {}
    for rule_id, span in hits:
        f = grouped.setdefault(rule_id, Finding(RULE_BY_ID[rule_id]))
        if span not in f.spans:
            f.spans.append(span)
    findings = sorted(grouped.values(), key=lambda f: (SEVERITY_ORDER[f.rule.severity], min(f.spans)))
    for f in findings:
        f.spans.sort()
    return CheckResult(findings=findings)


# ---------------- 비밀 값 판별 (두 언어 공통) ----------------
# 이름에 이 낱말이 '조각'으로 들어 있으면 비밀 값 후보입니다. sort_key·key_name처럼 비밀이 아닌 key는
# 앞에 api/secret/private/access가 붙을 때만 인정해 오탐을 줄입니다.
_SECRET_NAME_RE = re.compile(r"(^|_)(api_?key|secret(_?key)?|private_?key|access_?key|password|passwd|pwd|token|auth_?token)($|_)")
_NOT_SECRET_SUFFIX = ("_name", "_type", "_field", "_url", "_path", "_header", "_env", "_len", "_length", "_count")


def _snake(name: str) -> str:
    """apiKey → api_key, APIKey → api_key. 이름 모양이 달라도 같은 규칙을 쓰기 위함."""
    s = re.sub(r"([a-z0-9])([A-Z])", r"\1_\2", name)
    s = re.sub(r"([A-Z]+)([A-Z][a-z])", r"\1_\2", s)
    return s.lower()


def is_secret_name(name: str) -> bool:
    snake = _snake(name)
    return bool(_SECRET_NAME_RE.search(snake)) and not snake.endswith(_NOT_SECRET_SUFFIX)


def is_secret_value(value: str) -> bool:
    # 8자 이상, 공백 없음. 'OPENAI_API_KEY' 같은 환경 변수 '이름'은 값이 아니라서 제외합니다.
    return len(value) >= 8 and not re.search(r"\s", value) and not re.fullmatch(r"[A-Z0-9_]+", value)


# 이름과 상관없이 생김새만으로 확실한 키 (AI에 보내기 전에 가릴 때 함께 씀)
_KEY_SHAPES = re.compile(
    r"sk-[A-Za-z0-9_\-]{16,}|AKIA[0-9A-Z]{16}|gh[pous]_[A-Za-z0-9]{20,}|xox[abpr]-[A-Za-z0-9\-]{10,}"
    r"|AIza[0-9A-Za-z_\-]{30,}|-----BEGIN [A-Z ]*PRIVATE KEY-----"
)


def _key_shape_hits(language: Language, code: str) -> list[tuple[str, Span]]:
    """변수 이름이 openai_key·MY_CRED처럼 이름 규칙에 안 걸려도, 값이 실제 키 모양이면 확정 지적으로 잡습니다.

    이름 규칙은 오탐을 줄이려고 좁게 두었는데, 그 틈으로 진짜 키가 빠져나간 사례(실제 AI 점검)가 있어 보완합니다.
    키 모양은 접두사와 길이가 정해져 있어 잘못 잡을 일이 거의 없고, 주석 속 키도 저장소에 올라가면 똑같이 새므로 함께 잡습니다.
    """
    rule_id = "py-hardcoded-secret" if language == "python" else "js-hardcoded-secret"
    return [(rule_id, (code.count("\n", 0, m.start()) + 1,) * 2) for m in _KEY_SHAPES.finditer(code)]


# ---------------- Python (ast) ----------------
def _span(node: ast.AST) -> Span:
    return (node.lineno, getattr(node, "end_lineno", None) or node.lineno)


def _is_str(node: ast.AST) -> bool:
    return isinstance(node, ast.Constant) and isinstance(node.value, str)


def _built_sql(node: ast.AST) -> bool:
    """문자열을 값과 섞어 '만든' 것인가. 상수 문자열 하나는 안전하므로 False."""
    if isinstance(node, ast.JoinedStr):  # f"... {name} ..."
        return any(isinstance(v, ast.FormattedValue) for v in node.values)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Add):  # "..." + name
        parts = [node.left, node.right]
        return any(_is_str(p) or _built_sql(p) for p in parts) and not all(_is_str(p) for p in parts)
    if isinstance(node, ast.BinOp) and isinstance(node.op, ast.Mod):  # "... %s" % name
        return _is_str(node.left)
    if isinstance(node, ast.Call) and isinstance(node.func, ast.Attribute) and node.func.attr == "format":
        return _is_str(node.func.value)  # "... {}".format(name)
    return False


def _target_names(node: ast.AST) -> list[str]:
    if isinstance(node, ast.Name):
        return [node.id]
    if isinstance(node, ast.Attribute):
        return [node.attr]
    return []


class _PyVisitor(ast.NodeVisitor):
    def __init__(self) -> None:
        self.hits: list[tuple[str, Span]] = []

    def _hit(self, rule_id: str, node: ast.AST) -> None:
        self.hits.append((rule_id, _span(node)))

    def visit_Call(self, node: ast.Call) -> None:
        func = node.func
        name = func.attr if isinstance(func, ast.Attribute) else func.id if isinstance(func, ast.Name) else ""
        if name in ("execute", "executemany") and node.args and _built_sql(node.args[0]):
            self._hit("py-sql-concat", node)
        if isinstance(func, ast.Name) and func.id in ("eval", "exec"):
            self._hit("py-eval", node)
        if (isinstance(func, ast.Attribute) and isinstance(func.value, ast.Name) and func.value.id == "requests"
                and func.attr in ("get", "post", "put", "patch", "delete", "head", "request")):
            # **kwargs로 넘기면 timeout이 들어 있을 수 있어 판단하지 않습니다 (놓치는 쪽을 택함)
            if not any(k.arg == "timeout" or k.arg is None for k in node.keywords):
                self._hit("py-requests-no-timeout", node)
        for k in node.keywords:  # OpenAI(api_key="sk-...")
            if k.arg and is_secret_name(k.arg) and _is_str(k.value) and is_secret_value(k.value.value):
                self._hit("py-hardcoded-secret", k.value)
        self.generic_visit(node)

    def _check_assign(self, targets: list[ast.AST], value: Optional[ast.AST], node: ast.AST) -> None:
        if value is not None and _is_str(value) and is_secret_value(value.value):
            if any(is_secret_name(n) for t in targets for n in _target_names(t)):
                self._hit("py-hardcoded-secret", node)

    def visit_Assign(self, node: ast.Assign) -> None:
        self._check_assign(node.targets, node.value, node)
        self.generic_visit(node)

    def visit_AnnAssign(self, node: ast.AnnAssign) -> None:
        self._check_assign([node.target], node.value, node)
        self.generic_visit(node)

    def visit_Dict(self, node: ast.Dict) -> None:  # {"api_key": "sk-..."}
        for k, v in zip(node.keys, node.values):
            if k is not None and _is_str(k) and is_secret_name(k.value) and _is_str(v) and is_secret_value(v.value):
                self._hit("py-hardcoded-secret", v)
        self.generic_visit(node)

    def visit_ExceptHandler(self, node: ast.ExceptHandler) -> None:
        only_pass = all(isinstance(s, ast.Pass) or (isinstance(s, ast.Expr) and isinstance(s.value, ast.Constant)
                                                    and s.value.value is Ellipsis) for s in node.body)
        if node.type is None or only_pass:
            self.hits.append(("py-silent-except", (node.lineno, node.body[-1].end_lineno or node.lineno)))
        self.generic_visit(node)

    def _check_defaults(self, node: ast.AST, args: ast.arguments) -> None:
        for d in [*args.defaults, *[d for d in args.kw_defaults if d is not None]]:
            if isinstance(d, (ast.List, ast.Dict, ast.Set)):
                self._hit("py-mutable-default", d)

    def visit_FunctionDef(self, node: ast.FunctionDef) -> None:
        self._check_defaults(node, node.args)
        self.generic_visit(node)

    def visit_AsyncFunctionDef(self, node: ast.AsyncFunctionDef) -> None:
        self._check_defaults(node, node.args)
        self.generic_visit(node)


def _check_python(code: str):
    try:
        tree = ast.parse(code)
    except SyntaxError as exc:
        return CheckResult(findings=[], syntax_error=(exc.lineno or 1, exc.msg or "invalid syntax"))
    except ValueError:  # 소스에 널 문자 등이 섞인 경우
        return CheckResult(findings=[], syntax_error=(1, "코드에 읽을 수 없는 문자가 있습니다"))
    visitor = _PyVisitor()
    visitor.visit(tree)
    return visitor.hits


# ---------------- JavaScript·JSX (정규식) ----------------
def blank_js(code: str) -> str:
    """주석과 문자열 '내용'을 공백으로 바꾼 사본. 길이·줄바꿈이 그대로라 위치를 원본과 맞춰 쓸 수 있습니다.

    따옴표 자체는 남겨 "여기에 문자열이 있었다"는 흔적은 유지합니다. 정규식 리터럴(/.../)은 구분하지 않습니다(드묾).
    """
    out = list(code)
    i, n = 0, len(code)
    while i < n:
        c = code[i]
        if code.startswith("//", i):
            j = code.find("\n", i)
            j = n if j == -1 else j
            _blank(out, i, j)
            i = j
        elif code.startswith("/*", i):
            j = code.find("*/", i + 2)
            j = n if j == -1 else j + 2
            _blank(out, i, j)
            i = j
        elif c in "'\"`":
            j = i + 1
            while j < n and code[j] != c:
                if code[j] == "\\":
                    j += 1
                elif code[j] == "\n" and c != "`":  # 닫히지 않은 따옴표는 줄 끝까지만
                    break
                j += 1
            _blank(out, i + 1, min(j, n))
            i = j + 1
        else:
            i += 1
    return "".join(out)


def _blank(out: list[str], start: int, end: int) -> None:
    for k in range(start, end):
        if out[k] != "\n":
            out[k] = " "


def _line_of(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def _string_at(code: str, blanked: str, pos: int) -> Optional[str]:
    """pos에 있는 따옴표로 시작하는 문자열의 원래 내용. 템플릿 안에 ${...}가 있으면 값이 아니라서 None."""
    quote = blanked[pos] if pos < len(blanked) else ""
    if quote not in "'\"`":
        return None
    end = blanked.find(quote, pos + 1)
    if end == -1:
        return None
    value = code[pos + 1:end]
    return None if "${" in value else value


def _matching_paren(blanked: str, open_pos: int) -> Optional[tuple[int, bool]]:
    """여는 괄호와 짝인 닫는 괄호 위치, 그리고 가장 바깥 깊이에 쉼표가 있었는지."""
    depth, comma = 0, False
    for k in range(open_pos, len(blanked)):
        ch = blanked[k]
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return k, comma
        elif ch == "," and depth == 1:
            comma = True
    return None  # 코드가 중간에 잘림: 판단하지 않음


_JS_INNER_HTML = re.compile(r"\.\s*(?:innerHTML|outerHTML)\s*\+?=(?!=)|\bdangerouslySetInnerHTML\b")
_JS_EVAL = re.compile(r"(?<![\w$.])eval\s*\(|\bnew\s+Function\s*\(")
_JS_DECL = re.compile(r"\b(?:const|let|var)\s+([A-Za-z_$][\w$]*)\s*=\s*(?=['\"`])")
_JS_PROP = re.compile(r"(?<![\w$.])([A-Za-z_$][\w$]*)\s*:\s*(?=['\"`])")
_JS_STORAGE = re.compile(r"\blocalStorage\s*\.\s*setItem\s*\(\s*(?=['\"`])")
_JS_EFFECT = re.compile(r"(?<![\w$])(?:React\s*\.\s*)?useEffect\s*\(")
_TOKEN_KEY_RE = re.compile(r"token|jwt|auth", re.IGNORECASE)


def _check_javascript(code: str):
    blanked = blank_js(code)
    hits: list[tuple[str, Span]] = []

    def line_hit(rule_id: str, pos: int) -> None:
        line = _line_of(blanked, pos)
        hits.append((rule_id, (line, line)))

    for m in _JS_INNER_HTML.finditer(blanked):
        line_hit("js-inner-html", m.start())
    for m in _JS_EVAL.finditer(blanked):
        line_hit("js-eval", m.start())
    for pattern in (_JS_DECL, _JS_PROP):
        for m in pattern.finditer(blanked):
            value = _string_at(code, blanked, m.end())
            if value is not None and is_secret_name(m.group(1)) and is_secret_value(value):
                line_hit("js-hardcoded-secret", m.start())
    for m in _JS_STORAGE.finditer(blanked):
        key = _string_at(code, blanked, m.end())
        if key is not None and _TOKEN_KEY_RE.search(key):
            line_hit("js-token-in-storage", m.start())
    for m in _JS_EFFECT.finditer(blanked):
        found = _matching_paren(blanked, m.end() - 1)
        if found and not found[1]:
            end, _ = found
            hits.append(("js-effect-no-deps", (_line_of(blanked, m.start()), _line_of(blanked, end))))
    return hits


# ---------------- AI에 보내기 전 비밀 값 가리기 (설계서 §13-5) ----------------
MASK = "<숨김>"


def mask_secrets(language: Language, code: str) -> str:
    """비밀 키처럼 보이는 값을 가린 사본. 줄 수는 그대로라 AI가 말하는 줄 번호가 원본과 맞습니다."""
    masked = _KEY_SHAPES.sub(MASK, code)
    if language == "javascript":
        blanked = blank_js(masked)
        spans = []
        for pattern in (_JS_DECL, _JS_PROP):
            for m in pattern.finditer(blanked):
                value = _string_at(masked, blanked, m.end())
                if value is not None and is_secret_name(m.group(1)) and is_secret_value(value):
                    spans.append((m.end() + 1, m.end() + 1 + len(value)))
        for s, e in sorted(spans, reverse=True):  # 뒤에서부터 바꿔야 앞쪽 위치가 밀리지 않음
            masked = masked[:s] + MASK + masked[e:]
        return masked
    # Python: 이름 = "값" / 이름="값" / "이름": "값" 모양을 한 줄 안에서 찾아 값만 가립니다.
    pattern = re.compile(r"""(["']?)([A-Za-z_][\w]*)\1(\s*[:=]\s*)(["'])([^"'\n]*)\4""")

    def repl(m: re.Match) -> str:
        if is_secret_name(m.group(2)) and is_secret_value(m.group(5)):
            return f"{m.group(1)}{m.group(2)}{m.group(1)}{m.group(3)}{m.group(4)}{MASK}{m.group(4)}"
        return m.group(0)

    return pattern.sub(repl, masked)
