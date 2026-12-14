"""코드 지도와 AI 범위 고르기 (설계서 §17).

전문(최대 1,000줄)은 규칙 검사가 다 보고, AI는 사용자가 고른 범위(최대 200줄)만 봅니다.
이 파일은 그 사이를 잇습니다.
- build: 함수·클래스·메서드 목록(이름·줄 범위·길이·중첩 깊이)과 '참고' 표시
- suggest_range: 처음에 골라 둘 범위 (확정 지적이 가장 무거운 함수)
- context_lines: 범위 밖에서 AI에 함께 보낼 줄 (import 줄과, 범위에서 부르는 함수의 선언 줄)

모두 AI 없이 코드가 정합니다. Python은 ast(구문 분석)라 정확하고, JavaScript는 주석·문자열을 지운 사본에서
정규식과 괄호 짝으로 찾으므로 '대략적인 구분'입니다(새 패키지를 들이지 않기 위해).
"""

import ast
import re
from dataclasses import dataclass, field
from typing import Optional

from .review_rules import Finding, blank_js
from .schema import MAX_RANGE_CHARS, MAX_RANGE_LINES

LONG_LINES = 50  # 이보다 긴 함수에 '길어요' 참고 표시
DEEP_LEVEL = 4  # 이 이상 겹친 조건·반복문에 '깊어요' 참고 표시
MAX_CONTEXT_LINES = 30  # 범위 밖에서 함께 보내는 줄의 상한 (입력이 다시 길어지지 않게)
SEVERITY_WEIGHT = {"must": 3, "should": 1, "note": 0}

NOTE_LONG = f"{LONG_LINES}줄이 넘어요. 한 함수가 여러 일을 하고 있지 않은지 살펴보세요."
NOTE_DEEP = f"조건·반복이 {DEEP_LEVEL}단계 이상 겹쳐 있어요. 일찍 돌려주기(early return)로 펼칠 수 있는지 보세요."


@dataclass
class Item:
    name: str
    kind: str  # function | class | method
    start: int
    end: int
    depth: int = 0  # 안에서 가장 깊게 겹친 조건·반복문 수
    notes: list[str] = field(default_factory=list)

    @property
    def length(self) -> int:
        return self.end - self.start + 1

    def contains(self, line: int) -> bool:
        return self.start <= line <= self.end


def build(language: str, code: str) -> tuple[list[Item], bool]:
    """(지도 항목들, 정확한지). 문법 오류 코드는 규칙 검사에서 먼저 걸러지므로 여기 오지 않습니다."""
    items = _python(code) if language == "python" else _javascript(code)
    for it in items:
        if it.kind != "class" and it.length > LONG_LINES:
            it.notes.append(NOTE_LONG)
        if it.depth >= DEEP_LEVEL:
            it.notes.append(NOTE_DEEP)
    return sorted(items, key=lambda i: (i.start, i.end)), language == "python"


# ---------------- Python ----------------
_BLOCKS = (ast.If, ast.For, ast.AsyncFor, ast.While, ast.With, ast.AsyncWith, ast.Try, ast.Match)
_DEFS = (ast.FunctionDef, ast.AsyncFunctionDef, ast.ClassDef)


def _depth(node: ast.AST) -> int:
    """함수 안에서 if·for·while·with·try가 가장 깊게 겹친 수. 안쪽에 정의한 함수는 따로 세지 않습니다."""
    best = 0
    for child in ast.iter_child_nodes(node):
        if isinstance(child, _DEFS):
            continue
        inner = _depth(child)
        best = max(best, inner + 1 if isinstance(child, _BLOCKS) else inner)
    return best


def _python(code: str) -> list[Item]:
    tree = ast.parse(code)
    items: list[Item] = []
    # 최상위 함수·클래스와 클래스의 메서드만 지도에 올립니다. 함수 안의 함수는 바깥 함수의 일부로 봅니다.
    for node in tree.body:
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            items.append(Item(node.name, "function", _first_line(node), node.end_lineno or node.lineno, _depth(node)))
        elif isinstance(node, ast.ClassDef):
            items.append(Item(node.name, "class", _first_line(node), node.end_lineno or node.lineno))
            for sub in node.body:
                if isinstance(sub, (ast.FunctionDef, ast.AsyncFunctionDef)):
                    items.append(Item(f"{node.name}.{sub.name}", "method", _first_line(sub),
                                      sub.end_lineno or sub.lineno, _depth(sub)))
    return items


def _first_line(node: ast.AST) -> int:
    """데코레이터(@...)가 있으면 그 줄부터가 함수입니다."""
    decorators = getattr(node, "decorator_list", [])
    return min([node.lineno, *[d.lineno for d in decorators]])


# ---------------- JavaScript (대략) ----------------
_NAME = r"[A-Za-z_$][\w$]*"
_JS_FUNC = re.compile(rf"\b(?:async\s+)?function\s*\*?\s*({_NAME})\s*\(")
_JS_CLASS = re.compile(rf"\bclass\s+({_NAME})[^{{]*\{{")
# const f = (...) => {   /  const f = async x => {   /  f = function (...) {   /  const f = function name(...) {
_JS_ASSIGNED = re.compile(
    rf"(?:\b(?:const|let|var)\s+)?({_NAME})\s*=\s*(?:async\s+)?(?:function\b\s*\*?\s*(?:{_NAME})?\s*\(|\(|{_NAME}\s*=>)"
)
_JS_METHOD = re.compile(rf"^[ \t]*(?:(?:static|async|get|set)\s+)*\*?\s*({_NAME})\s*\(", re.MULTILINE)
_NOT_METHOD = {"if", "for", "while", "switch", "catch", "function", "return", "with"}


def _line(text: str, pos: int) -> int:
    return text.count("\n", 0, pos) + 1


def _match(blanked: str, open_pos: int) -> Optional[int]:
    """여는 괄호와 짝인 닫는 괄호 위치. 코드가 잘려 짝이 없으면 None."""
    depth = 0
    for k in range(open_pos, len(blanked)):
        ch = blanked[k]
        if ch in "([{":
            depth += 1
        elif ch in ")]}":
            depth -= 1
            if depth == 0:
                return k
    return None


def _body_after(blanked: str, pos: int) -> Optional[tuple[int, int]]:
    """pos 뒤에서 함수 몸통을 찾아 (여는 위치, 닫는 위치). 화살표 함수의 (...) 몸통도 받습니다."""
    k = pos
    while k < len(blanked) and blanked[k] in " \t\r\n":
        k += 1
    if blanked.startswith("=>", k):
        k += 2
        while k < len(blanked) and blanked[k] in " \t\r\n":
            k += 1
    if k < len(blanked) and blanked[k] in "{(":
        end = _match(blanked, k)
        return (k, end) if end is not None else None
    return None


def _brace_depth(blanked: str, start: int, end: int) -> int:
    """몸통 안에서 { 가 가장 깊게 겹친 수 - 1 (몸통 자체는 빼고). 객체 리터럴도 세므로 대략값입니다."""
    depth = best = 0
    for ch in blanked[start:end + 1]:
        if ch == "{":
            depth += 1
            best = max(best, depth)
        elif ch == "}":
            depth -= 1
    return max(0, best - 1)


def _javascript(code: str) -> list[Item]:
    blanked = blank_js(code)
    found: list[tuple[Item, int, int]] = []  # (항목, 몸통 시작 위치, 끝 위치)

    def add(name: str, kind: str, start_pos: int, body: Optional[tuple[int, int]]) -> None:
        if body is None:
            return
        b_start, b_end = body
        depth = 0 if kind == "class" else _brace_depth(blanked, b_start, b_end)
        found.append((Item(name, kind, _line(blanked, start_pos), _line(blanked, b_end), depth), b_start, b_end))

    # 대입 형태를 먼저 찾습니다: const f = function g() {...}는 두 패턴에 모두 걸리는데, 부르는 이름은 f라서.
    for m in _JS_ASSIGNED.finditer(blanked):
        text = m.group(0)
        if text.endswith("=>"):  # x => ...
            body = _body_after(blanked, m.end())
        else:
            close = _match(blanked, m.end() - 1)
            body = None
            if close is not None:
                after = blanked[close + 1:].lstrip()
                # (...) 뒤에 => 가 없으면 함수가 아니라 괄호 친 계산식입니다: const total = (a + b);
                if "function" in text or after.startswith("=>"):
                    body = _body_after(blanked, close + 1)
        add(m.group(1), "function", m.start(), body)
    for m in _JS_FUNC.finditer(blanked):
        close = _match(blanked, m.end() - 1)
        if close is not None:
            add(m.group(1), "function", m.start(), _body_after(blanked, close + 1))
    classes = []
    for m in _JS_CLASS.finditer(blanked):
        close = _match(blanked, m.end() - 1)
        if close is not None:
            add(m.group(1), "class", m.start(), (m.end() - 1, close))
            classes.append((m.group(1), m.end() - 1, close))
    for cname, c_open, c_close in classes:
        for m in _JS_METHOD.finditer(blanked, c_open + 1, c_close):
            # 클래스 몸통 바로 아래(깊이 1)에 있는 것만 메서드입니다. 메서드 안의 if(...) 등은 걸러집니다.
            inside = blanked[c_open:m.start()]
            if inside.count("{") - inside.count("}") != 1 or m.group(1) in _NOT_METHOD:
                continue
            close = _match(blanked, m.end() - 1)
            if close is not None:
                add(f"{cname}.{m.group(1)}", "method", m.start(), _body_after(blanked, close + 1))

    # 같은 곳을 두 패턴이 잡은 경우와, 다른 함수 안에 든 함수(콜백 등)는 지도에서 뺍니다.
    items: list[Item] = []
    seen: set[tuple[int, int]] = set()
    outer = [(it, s, e) for it, s, e in found if it.kind != "method"]
    for it, s, e in sorted(found, key=lambda x: (x[1], -x[2])):
        if (s, e) in seen:
            continue
        inside_other = any(
            o is not it and os_ <= s and e <= oe and (os_, oe) != (s, e)
            and not (o.kind == "class" and it.kind == "method")
            for o, os_, oe in outer
        )
        if inside_other:
            continue
        seen.add((s, e))
        items.append(it)
    return items


# ---------------- 범위 ----------------
def finding_count(item: Item, findings: list[Finding]) -> int:
    return sum(1 for f in findings for s, e in f.spans if item.start <= s <= item.end or item.start <= e <= item.end)


def _weight(item: Item, findings: list[Finding]) -> int:
    return sum(SEVERITY_WEIGHT[f.rule.severity] for f in findings for s, e in f.spans
               if item.start <= s <= item.end or item.start <= e <= item.end)


def fit_range(lines: list[str], start: int, end: int) -> tuple[int, int]:
    """AI 상한(200줄·6,000자)에 맞게 끝 줄을 당깁니다. 시작 줄은 그대로 둡니다."""
    end = min(end, start + MAX_RANGE_LINES - 1, len(lines))
    while end > start and len("\n".join(lines[start - 1:end])) > MAX_RANGE_CHARS:
        end -= 1
    return start, end


def range_ok(lines: list[str], start: int, end: int) -> bool:
    return (1 <= start <= end <= len(lines) and end - start + 1 <= MAX_RANGE_LINES
            and len("\n".join(lines[start - 1:end])) <= MAX_RANGE_CHARS)


def needs_range(lines: list[str]) -> bool:
    """전문이 AI 상한 안이면 고를 필요 없이 전체를 봅니다 (짧은 코드는 지금과 같은 경험)."""
    return not range_ok(lines, 1, len(lines))


def suggest_range(items: list[Item], findings: list[Finding], lines: list[str]) -> tuple[int, int]:
    """처음에 골라 둘 범위: 확정 지적 무게(꼭 고치기 3·고치면 좋음 1)가 가장 큰 함수, 없으면 가장 긴 함수, 지도가 비면 앞부분."""
    if not needs_range(lines):
        return 1, len(lines)
    candidates = [it for it in items if it.kind != "class"]
    if candidates:
        best = max(candidates, key=lambda it: (_weight(it, findings), it.length, -it.start))
        return fit_range(lines, best.start, best.end)
    return fit_range(lines, 1, len(lines))


# ---------------- AI에 함께 보낼 맥락 ----------------
_PY_IMPORT = re.compile(r"^(?:import|from)\s+\S")
_JS_IMPORT = re.compile(r"^(?:import\b|(?:const|let|var)\s+.*=\s*require\s*\()")


def context_lines(language: str, lines: list[str], rng: tuple[int, int], items: list[Item]) -> list[int]:
    """범위 밖에서 함께 보낼 줄 번호: 맨 앞이 들여쓰기 없는 import 줄과, 범위 안에서 부르는 같은 파일 함수의 선언 줄.

    이것만 보내는 이유: 범위만 보내면 AI가 '정의되지 않은 함수·모듈' 같은 틀린 의견을 내기 쉽고,
    전체를 보내면 범위를 고른 의미(짧은 입력 → 빠른 응답)가 사라집니다.
    """
    start, end = rng
    pattern = _PY_IMPORT if language == "python" else _JS_IMPORT
    picked = {n for n, text in enumerate(lines, start=1) if not (start <= n <= end) and pattern.match(text)}
    body = "\n".join(lines[start - 1:end])
    for it in items:
        if it.kind == "class" or start <= it.start <= end:
            continue
        short = it.name.split(".")[-1]
        if re.search(rf"(?<![\w$]){re.escape(short)}\s*\(", body):
            picked.add(it.start)
    return sorted(picked)[:MAX_CONTEXT_LINES]
