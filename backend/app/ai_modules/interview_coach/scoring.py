"""채점·출제·집계 규칙 (설계서 §5). 전부 순수 함수라 DB나 AI 없이 단위 테스트할 수 있습니다.

핵심: 점수와 등급은 여기서만 계산합니다. AI가 내놓는 것은 포인트별 상태와 근거 인용문뿐이고,
그 인용문도 실제 답변에서 찾지 못하면 인정하지 않습니다.
"""

import random
import re
from collections import Counter
from difflib import SequenceMatcher
from typing import Any, Collection, Iterable, Optional

from .bank import Question
from .glossary import CORE_TERMS, Term, find_terms

STATUS_VALUE = {"covered": 1.0, "partial": 0.5, "missing": 0.0}
STATUS_RANK = {"missing": 0, "partial": 1, "covered": 2}
MIN_QUOTE_LEN = 4  # 너무 짧은 인용("네", "DB")은 근거로 보기 어렵습니다

GRADE_GOOD, GRADE_OK, GRADE_LOW = "우수", "보통", "보완 필요"


def _norm(text: str) -> str:
    # 줄바꿈·연속 공백 차이로 같은 문장을 못 찾는 일을 막고, 영어는 대소문자를 무시합니다.
    return re.sub(r"\s+", " ", text or "").strip().lower()


FUZZY_MIN_RATIO = 0.85  # 인용문 글자의 85% 이상이 같은 순서로 답변 한 구간에 있으면 같은 문장으로 봅니다


# 문장 끝(. ? ! 。) 뒤 공백, 또는 AI가 생략 표시로 쓰는 '…'·'...'에서 근거를 나눕니다.
_QUOTE_SPLIT = re.compile(r"(?<=[.!?。])\s+|\s*(?:…|\.{3})\s*")
QUOTE_JOIN = " … "  # 여러 문장을 찾았을 때 화면에 이어 보이는 구분 표시


def find_quote(quote: str, answer_text: str) -> Optional[str]:
    """AI 인용문을 답변에서 찾습니다. 통째로 못 찾으면 문장마다 따로 찾습니다 (설계서 §20).

    왜 문장별로도 보나: 실제 AI가 답변의 1번째와 3번째 문장을 이어 붙여 근거 하나로 보낸 일이 있었습니다.
    두 문장 모두 답변에 있는데도 한 구간으로는 맞지 않아 '근거 없음'으로 깎였고, 같은 답이 회차마다 75점·62점을 오갔습니다.
    나눈 문장이 '모두' 답변에 있어야 인정하므로, 지어낸 문장이 하나라도 섞이면 지금처럼 내려갑니다.
    """
    found = _find_span(quote, answer_text)
    if found:
        return found
    pieces = [x for x in (part.strip(" \"'“”‘’") for part in _QUOTE_SPLIT.split(quote or "")) if x]
    if len(pieces) < 2:
        return None
    spans = [_find_span(piece, answer_text) for piece in pieces]
    return QUOTE_JOIN.join(spans) if all(spans) else None


def _find_span(quote: str, answer_text: str) -> Optional[str]:
    """AI가 준 인용문이 답변 속 어느 구간인지 찾아 그 구간(답변 쪽 글자)을 돌려줍니다. 없으면 None.

    왜 '거의 같음'까지 인정하나: 실제 AI는 인용할 때 조사·띄어쓰기를 살짝 바꾸는 일이 잦습니다.
    완전히 같은 글자만 인정하면 정당한 답도 '근거 없음'으로 깎여 사용자가 납득하지 못합니다.
    반대로 기준을 너무 낮추면 AI가 지어낸 문장도 통과하므로, 한 구간 안에서 순서대로 85% 이상 겹칠 때만 인정합니다.
    """
    q = _norm(quote).strip(" \"'“”‘’")
    a = _norm(answer_text)
    if len(q) < MIN_QUOTE_LEN:
        return None
    if q in a:
        return q
    size = int(len(q) * 1.2) + 2  # 답변 쪽 구간은 인용문보다 조금 길게 잡아 글자가 끼어든 경우도 비교
    step = max(1, len(q) // 5)
    starts = list(range(0, max(1, len(a) - len(q) + 1), step)) + [max(0, len(a) - size)]
    best: tuple[float, str] = (0.0, "")
    for start in starts:
        window = a[start : start + size]
        blocks = [b for b in SequenceMatcher(None, q, window, autojunk=False).get_matching_blocks() if b.size]
        if not blocks:
            continue
        ratio = sum(b.size for b in blocks) / len(q)
        if ratio > best[0]:
            best = (ratio, window[blocks[0].b : blocks[-1].b + blocks[-1].size])
    return best[1].strip() if best[0] >= FUZZY_MIN_RATIO else None


def quote_found(quote: str, answer_text: str) -> bool:
    return find_quote(quote, answer_text) is not None


def verify(question: Question, ai_items: Iterable[Any], answer_text: str) -> list[dict]:
    """AI 판정을 채점표 순서대로 정리하고, 근거가 답변에 없으면 missing으로 내립니다.

    AI가 빠뜨린 포인트, 채점표에 없는 point_id는 무시하고 missing으로 둡니다.
    """
    by_id = {}
    for item in ai_items:
        by_id.setdefault(item.point_id, item)  # 같은 id가 여러 번 오면 첫 번째만

    results = []
    for p in question.points:
        item = by_id.get(p.id)
        status, quote, downgraded = "missing", "", False
        if item is not None and item.status in STATUS_VALUE and item.status != "missing":
            found = find_quote(item.quote, answer_text)
            if found:
                status, quote = item.status, _display_quote(item.quote, found, answer_text)
            else:
                downgraded = True  # AI는 다뤘다고 했지만 답변에서 근거를 찾지 못함
        results.append(
            {"id": p.id, "label": p.label, "weight": p.weight, "required": p.required,
             "status": status, "quote": quote, "downgraded": downgraded}
        )
    return results


def score(results: list[dict]) -> int:
    total = sum(r["weight"] for r in results)
    if total == 0:
        return 0
    got = sum(r["weight"] * STATUS_VALUE[r["status"]] for r in results)
    return round(100 * got / total)


def grade(results: list[dict], value: Optional[int] = None) -> str:
    value = score(results) if value is None else value
    if value >= 80:
        g = GRADE_GOOD
    elif value >= 50:
        g = GRADE_OK
    else:
        g = GRADE_LOW
    # 핵심(필수) 포인트를 통째로 놓친 답은 다른 걸 아무리 잘 써도 '우수'를 주지 않습니다.
    if g == GRADE_GOOD and any(r["required"] and r["status"] == "missing" for r in results):
        g = GRADE_OK
    return g


def _display_quote(ai_quote: str, found: str, answer_text: str) -> str:
    """화면에 보일 근거: AI 인용이 답변에 글자 그대로 있으면 그것을, 아니면 답변에서 찾은 구간을 씁니다."""
    ai_quote = (ai_quote or "").strip()
    return ai_quote if ai_quote and ai_quote in answer_text else found


FOLLOWUP_CANDIDATES = 2


def followup_candidates(results: list[dict], limit: int = FOLLOWUP_CANDIDATES) -> list[str]:
    """꼬리질문 후보: 필수 missing → 가중치 큰 missing → 가중치 큰 partial 순으로 최대 limit개.

    왜 하나로 정하지 않고 후보를 주나: 우선순위만으로 고르면 답변과 상관없이 늘 채점표 순서대로 묻게 됩니다.
    코드는 '물어볼 가치가 있는 포인트'를 좁히고, 그중 답변과 자연스럽게 이어지는 하나는 AI가 고릅니다.
    """
    order = [p for p in results if p["status"] == "missing" and p["required"]]
    order += sorted((p for p in results if p["status"] == "missing" and not p["required"]), key=lambda p: -p["weight"])
    order += sorted((p for p in results if p["status"] == "partial"), key=lambda p: -p["weight"])
    return [p["id"] for p in order[:limit]]


def pick_followup_target(results: list[dict]) -> Optional[str]:
    """후보 중 1순위 (AI가 고르지 못했을 때의 기본값)."""
    candidates = followup_candidates(results)
    return candidates[0] if candidates else None


def choose_target(candidates: list[str], ai_choice: Optional[str]) -> Optional[str]:
    """AI가 고른 포인트가 후보 안에 있을 때만 받아들입니다. 아니면 1순위로 되돌립니다."""
    if not candidates:
        return None
    return ai_choice if ai_choice in candidates else candidates[0]


MAX_NOTES = 2  # 프롬프트의 '최대 2개'와 같은 값 (설계서 §19)


def verify_notes(items: Iterable[Any], answer_text: str, limit: int = MAX_NOTES) -> list[dict]:
    """채점표 밖 좋은 언급(extras)이나 틀린 설명(misconceptions)을 근거 확인 후 남깁니다.

    점수에는 넣지 않습니다(같은 답 = 같은 점수 유지). 근거 문장이 답변에 없는 항목은 버립니다.
    """
    kept: list[dict] = []
    for item in items:
        note = (item.note or "").strip()
        found = find_quote(item.quote, answer_text)
        if not note or not found:
            continue
        kept.append({"quote": _display_quote(item.quote, found, answer_text), "note": note})
        if len(kept) >= limit:
            break
    return kept


def apply_followup(results: list[dict], point_id: str, status: str, quote: str, followup_text: str) -> list[dict]:
    """꼬리질문 답변으로 한 포인트만 다시 판정합니다. 상태는 올라가기만 합니다(실수로 깎이지 않게)."""
    merged = [dict(r) for r in results]
    for r in merged:
        if r["id"] != point_id or status not in STATUS_RANK or status == "missing":
            continue
        found = find_quote(quote, followup_text)
        if not found:
            continue  # 꼬리질문 답변에서도 근거를 찾지 못하면 그대로 둡니다
        if STATUS_RANK[status] > STATUS_RANK[r["status"]]:
            r.update(status=status, quote=_display_quote(quote, found, followup_text), downgraded=False)
    return merged


VARIANT_MIN_LEN = 15
VARIANT_MAX_LEN = 400


def variant_problems(question: Question, text: str) -> list[str]:
    """상황 변형 질문이 쓸 만한지 코드로 검사합니다 (설계서 §5-9). 문제가 없으면 빈 목록.

    왜 검사하나: AI가 문장을 바꾸다 보면 "트랜잭션을 써서 막으려면?"처럼 정답 단어를 질문에 넣어 버리기 쉽습니다.
    그러면 질문을 그대로 따라 말해도 점수를 받습니다. 원래 질문에 없던 채점 단어가 새로 들어가면 거부합니다.
    hint_keywords는 Mock 판정용 단어지만, '정답에 가까운 단어 목록'이라 누출 검사 기준으로도 씁니다.
    """
    problems = []
    stripped = (text or "").strip()
    if not VARIANT_MIN_LEN <= len(stripped) <= VARIANT_MAX_LEN:
        problems.append("length")
    if not (stripped.endswith("?") or stripped.endswith("요.")):
        problems.append("not_question")
    body, base = _norm(stripped), _norm(question.text)
    leaked = []
    for p in question.points:
        if _norm(p.label) in body:
            problems.append(f"label:{p.id}")
        if any(k.lower() in body and k.lower() not in base for k in p.hint_keywords):
            leaked.append(p)
    if any(p.required for p in leaked):
        problems.append("leak_required")
    if len(leaked) >= 2:
        problems.append("leak_many")
    return problems


def followup_problems(question: Question, point_id: str, text: str, context: str) -> list[str]:
    """AI가 쓴 꼬리질문이 정답을 흘리는지 검사합니다. 문제가 없으면 빈 목록.

    2026-12-08 실제 모드 점검에서 "비용이나 응답 속도, 중간 내용은 어떨까요?"처럼 채점표 문구는 피하면서
    정답을 바꿔 말해 담은 꼬리질문이 나왔습니다. 그래서 변형 질문과 같은 방식으로 판정 단어를 봅니다.
    context(지원자 답변 + 실제로 물은 질문 + 원래 질문)에 이미 있던 단어는 다시 써도 괜찮습니다.
    """
    problems = []
    body, known = _norm(text), _norm(context)
    leaked = []
    for p in question.points:
        if _norm(p.label) in body:
            problems.append(f"label:{p.id}")
        if any(k.lower() in body and k.lower() not in known for k in p.hint_keywords):
            leaked.append(p)
    if any(p.id == point_id for p in leaked):
        problems.append("leak_target")  # 꼬리질문 대상 포인트의 정답 단어
    if len(leaked) >= 2:
        problems.append("leak_many")
    return problems


def term_hidden_before_answer(question: Question, term: Term) -> bool:
    """답하기 전에 이 용어 설명을 숨겨야 하는지 (설계서 §11-4).

    1. 질문이 묻는 개념(CORE_TERMS): 설명이 곧 정답의 일부입니다.
    2. 용어가 이 질문의 채점 단어와 겹침: 예) fe-rerender의 React는 채점 단어 react.memo와 겹칩니다.
    """
    if term.id in CORE_TERMS.get(question.id, ()):
        return True
    hints = [k.lower() for p in question.points for k in p.hint_keywords]
    return any(h in n.lower() or n.lower() in h for n in term.names for h in hints)


def visible_terms(question: Question, shown_text: str, answered: bool) -> list[Term]:
    """이 문항에서 보여 줄 사전 용어.

    - 답하기 전: 실제로 보여 준 질문 문장에 나온 용어 중 숨길 것(위 규칙)을 뺀 목록
    - 채점 뒤: 원래 질문 문장도 함께 공개되므로 두 문장에 나온 용어 전부 (개념 용어 포함)
    """
    if not answered:
        return [t for t in find_terms(shown_text) if not term_hidden_before_answer(question, t)]
    terms: list[Term] = []
    for t in find_terms(shown_text) + find_terms(question.text):  # 보여 준 문장의 용어를 앞에
        if t not in terms:
            terms.append(t)
    return terms


STUDY_TERMS_LIMIT = 6


def study_terms(
    track_questions: list[Question], session_questions: list[Question], missed: dict[str, int],
    limit: int = STUDY_TERMS_LIMIT,
) -> list[tuple[Term, Question]]:
    """채점을 기다리는 동안 보여 줄 용어와 그 용어가 나온 문항 (설계서 §22-5).

    기다리는 동안에는 꼬리질문과 이번 연습의 다음 문항이 아직 남아 있어, 아무 용어나 보여 주면 정답을 흘립니다.
    1. 후보: 이번 연습에 '없는' 같은 트랙 문항의 질문 문장(원래 질문 + 상황 질문)에 나오는 용어
    2. 그 문항 기준으로 답하기 전에 숨기는 용어(개념 용어·채점 단어와 겹침)는 뺌: 나중 연습에서 그 문항이 나올 때 대비
    3. 이번 연습의 모든 문항 기준으로도 숨김 대상이거나 설명이 채점 단어를 흘리면 뺌
    자주 빠뜨린 포인트가 있는 문항의 용어를 먼저, 나머지는 문항 은행 순서. 무작위가 없어 같은 입력이면 늘 같은 결과입니다.
    """
    in_session = {q.id for q in session_questions}
    candidates = [q for q in track_questions if q.id not in in_session]
    order = {q.id: i for i, q in enumerate(candidates)}
    candidates.sort(key=lambda q: (-missed.get(q.id, 0), order[q.id]))

    def leaks_now(term: Term) -> bool:
        return any(term_hidden_before_answer(sq, term) or term_leaks(sq, term, sq.text) for sq in session_questions)

    picked: list[tuple[Term, Question]] = []
    seen: set[str] = set()
    for q in candidates:
        # 원래 질문과 직접 써 둔 상황 질문 문장 모두에서 찾습니다(원래 질문만으로는 트랙당 1~3개뿐이었음).
        for t in find_terms(" ".join((q.text, *q.scenarios))):
            if t.id in seen or term_hidden_before_answer(q, t) or leaks_now(t):
                continue
            seen.add(t.id)
            picked.append((t, q))
            if len(picked) >= limit:
                return picked
    return picked


def term_leaks(question: Question, term: Term, shown_text: str) -> list[str]:
    """답하기 전에 보이는 용어 설명이 채점 단어를 흘리는지 (설계서 §11-5, 변형 질문 검사와 같은 규칙).

    질문 문장에 이미 있던 단어는 괜찮습니다. 필수 포인트의 채점 단어가 새로 나오거나,
    2개 이상 포인트의 채점 단어가 새로 나오면 누출로 봅니다. 문제가 있는 포인트 id 목록(없으면 빈 목록).
    """
    return text_leaks(question, term.short, shown_text)


def text_leaks(question: Question, body_text: str, shown_text: str) -> list[str]:
    """답하기 전에 보이는 글(용어 설명, 코드 점검 꼬리표)이 채점 단어를 흘리는지. 규칙은 term_leaks 설명과 같습니다."""
    body, known = _norm(body_text), _norm(f"{question.text} {shown_text}")
    leaked = [p for p in question.points
              if any(k.lower() in body and k.lower() not in known for k in p.hint_keywords)]
    if any(p.required for p in leaked) or len(leaked) >= 2:
        return [p.id for p in leaked]
    return []


REVIEW_LINK_PREFIX = "코드 점검과 이어진 질문"


def review_link_text(question: Question, rule_title: str, shown_text: str) -> str:
    """질문 위 꼬리표 문구 (설계서 §27-5). 규칙 제목이 채점 단어를 흘리면 제목은 빼고 앞부분만 씁니다."""
    if text_leaks(question, rule_title, shown_text):
        return REVIEW_LINK_PREFIX
    return f"{REVIEW_LINK_PREFIX} · {rule_title}"


def order_questions(
    questions: list[Question], missed: dict[str, int], recent: set[str], seed: int, count: int,
    linked: Collection[str] = (),
) -> list[str]:
    """출제 순서: 많이 놓친 질문 먼저 → 직전 세션 질문은 뒤로 → 나머지는 seed로 섞기(같은 seed면 같은 순서).

    linked = 코드 점검에서 고치지 않은 지적과 이어진 질문 id (설계서 §27). '한 번 놓친 것'과 같은 무게(+1)라서,
    실제로 여러 번 놓친 질문을 밀어내지 않으면서 앞쪽으로 옵니다.
    """
    rng = random.Random(seed)
    shuffled = list(questions)
    rng.shuffle(shuffled)
    tie = {q.id: i for i, q in enumerate(shuffled)}
    weight = {q.id: missed.get(q.id, 0) + (1 if q.id in linked else 0) for q in questions}
    ranked = sorted(questions, key=lambda q: (-weight[q.id], q.id in recent, tie[q.id]))
    return [q.id for q in ranked[:count]]


def missed_by_question(judgment_lists: Iterable[tuple[str, list[dict]]]) -> dict[str, int]:
    """(question_id, 최종 판정) 목록에서 질문별 missing 개수를 셉니다."""
    counts: Counter = Counter()
    for qid, results in judgment_lists:
        counts[qid] += sum(1 for r in results if r["status"] == "missing")
    return dict(counts)


def weak_points(judgment_lists: Iterable[tuple[str, list[dict]]], topics: dict[str, str], limit: int = 5) -> list[dict]:
    """자주 놓친 포인트 Top N. 같은 횟수면 가중치 큰 것 먼저.

    judgment_lists는 오래된 답부터 와야 합니다. 질문마다 마지막 판정을 '가장 최근 답'으로 보고,
    거기서 다룬 포인트는 fixed=True로 표시합니다(설계서 §24-5). 놓친 횟수는 기록이라 줄이지 않고,
    Top N을 고른 뒤에 고치지 못한 것을 앞으로 옮깁니다.
    """
    counts: Counter = Counter()
    info: dict[tuple[str, str], dict] = {}
    latest: dict[str, dict[str, str]] = {}
    for qid, results in judgment_lists:
        latest[qid] = {r["id"]: r["status"] for r in results}
        for r in results:
            if r["status"] == "missing":
                key = (qid, r["id"])
                counts[key] += 1
                info[key] = r
    ranked = sorted(counts.items(), key=lambda kv: (-kv[1], -info[kv[0]]["weight"], kv[0]))[:limit]
    rows = [
        {"question_id": qid, "point_id": pid, "label": info[(qid, pid)]["label"],
         "topic": topics.get(qid, ""), "missed": n,
         "fixed": latest.get(qid, {}).get(pid) == "covered"}
        for (qid, pid), n in ranked
    ]
    return sorted(rows, key=lambda r: r["fixed"])  # 안정 정렬이라 같은 그룹 안의 순서는 그대로


def compare_points(prev: list[dict], now: list[dict]) -> dict[str, list[dict]]:
    """같은 질문의 두 판정(지난번, 이번)을 비교합니다 (설계서 §24-5). 둘 다 최종 판정이어야 합니다.

    '부분'은 다룬 것으로 치지 않습니다(§21 기준). 그래서 부분 → 다룸만 '새로 다룸', 다룸 → 부분은 '놓침'입니다.

    포인트마다 지난번·이번 판정(prev·now)과 경계 변화 여부(edge)를 함께 싣습니다(§26).
    edge = 두 판정이 다르고 그중 하나가 '부분'. 같은 답도 가끔 이 경계에서 판정이 바뀌므로(§25-8),
    화면이 '확실한 변화(안 다룸 ↔ 다룸)'와 구분해 보여 줍니다. 묶음(gained·still·lost)은 그대로 둡니다.
    순서는 채점표 순서를 따르되, 각 묶음 안에서 확실한 변화를 경계 변화보다 앞에 둡니다.
    """
    before = {r["id"]: r["status"] for r in prev}
    out: dict[str, list[dict]] = {"gained": [], "still": [], "lost": []}
    for r in now:
        old = before.get(r["id"], "missing")
        new = r["status"]
        was, is_ = old == "covered", new == "covered"
        ref = {"id": r["id"], "label": r["label"], "prev": old, "now": new,
               "edge": old != new and "partial" in (old, new)}
        if is_ and not was:
            out["gained"].append(ref)
        elif was and not is_:
            out["lost"].append(ref)
        elif not was and not is_:
            out["still"].append(ref)
    return {k: sorted(v, key=lambda ref: ref["edge"]) for k, v in out.items()}  # 안정 정렬: 확실한 변화 먼저


def summarize(items: list[tuple[Question, int, str, list[dict]]]) -> dict:
    """세션 요약: 문항별 점수, 평균, 잘한 점(다룬 필수·고가중 포인트), 보완할 점 Top 3."""
    rows = [{"question_id": q.id, "question": q.text, "topic": q.topic, "score": s, "grade": g} for q, s, g, _ in items]
    average = round(sum(s for _, s, _, _ in items) / len(items)) if items else 0
    covered = [r for _, _, _, rs in items for r in rs if r["status"] == "covered"]
    missing = [r for _, _, _, rs in items for r in rs if r["status"] != "covered"]
    strengths = [r["label"] for r in sorted(covered, key=lambda r: (-r["required"], -r["weight"]))[:3]]
    to_improve = [
        r["label"]
        for r in sorted(missing, key=lambda r: (r["status"] != "missing", -r["required"], -r["weight"]))[:3]
    ]
    return {"items": rows, "average": average, "strengths": strengths, "to_improve": to_improve}
