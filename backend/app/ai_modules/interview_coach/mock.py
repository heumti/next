"""Mock 모드(OPENAI_MOCK_MODE=true)용 가짜 AI 응답. 테스트는 실제 AI를 부르지 않으므로 여기서 결정적으로 만듭니다.

규칙(설계서 §6): 포인트의 hint_keywords 중 답변에 들어 있는 개수로 판정합니다.
- 2개 이상 → covered, 1개 → partial(키워드가 2개 이상 정의된 포인트) 또는 covered(1개뿐인 포인트), 0개 → missing
- quote: 첫 키워드가 든 문장을 답변에서 그대로 잘라 냅니다 (근거 확인을 통과하도록)
- extras·misconceptions: 테스트에서 화면 표시를 확인할 수 있게, 아래 표식 문구가 들어 있을 때만 만듭니다.
- 꼬리질문: 후보 1순위 + 정답을 말하지 않는 면접관 질문(prompt.fallback_followup)
- 상황 변형 질문: bank의 시나리오 중 하나 (세션 id와 문항 번호로 결정)
"""

import re
from typing import Optional

from .bank import Point, Question, pick_scenario
from .prompt import fallback_followup
from . import scoring
from .schema import Coaching, Evaluation, FollowupJudgment, Judgments, Note, PointJudgment, Variant

# 문장 끝 부호 뒤에 공백이 올 때만 자릅니다 ("Promise.all"처럼 단어 안의 점에서 끊지 않게).
_SENTENCE_SPLIT_RE = re.compile(r"(?<=[.!?。])\s+|\n+")

# Mock 전용 표식: 이 말이 든 문장을 채점표 밖 좋은 언급 / 틀린 설명으로 처리합니다.
MOCK_EXTRA_MARK = "추가로"
MOCK_MISCONCEPTION_MARK = "항상 빠릅니다"


def _sentence_with(text: str, keyword: str) -> str:
    for sentence in _SENTENCE_SPLIT_RE.split(text):
        if keyword in sentence.lower():
            return sentence.strip()
    return ""


def judge_point(point: Point, text: str) -> tuple[str, str]:
    lowered = text.lower()
    hits = [k for k in point.hint_keywords if k.lower() in lowered]
    if not hits:
        return "missing", ""
    status = "covered" if len(hits) >= 2 or len(point.hint_keywords) == 1 else "partial"
    return status, _sentence_with(text, hits[0].lower())


def judge(question: Question, text: str) -> Judgments:
    items = []
    for p in question.points:
        status, quote = judge_point(p, text)
        items.append(PointJudgment(point_id=p.id, status=status, quote=quote))
    extras, misconceptions = [], []
    if MOCK_EXTRA_MARK in text:
        extras.append(Note(quote=_sentence_with(text, MOCK_EXTRA_MARK), note="채점표 밖이지만 실무에서 의미 있는 관점입니다."))
    if MOCK_MISCONCEPTION_MARK in text:
        misconceptions.append(
            Note(quote=_sentence_with(text, MOCK_MISCONCEPTION_MARK), note="항상 그렇지는 않습니다. 조건에 따라 달라집니다.")
        )
    return Judgments(items=items, extras=extras, misconceptions=misconceptions)


def coach(results: list[dict], candidates: list[Point]) -> Coaching:
    covered = [r["label"] for r in results if r["status"] == "covered"]
    first = f"'{covered[0]}'을(를) 잘 설명하셨습니다." if covered else "질문의 핵심부터 차근차근 짚어 보면 좋겠습니다."
    if not candidates:
        return Coaching(point_id="", feedback=f"{first} 채점표의 포인트를 모두 다루셨습니다.", followup_question="")
    target: Optional[Point] = candidates[0]
    return Coaching(
        point_id=target.id,
        feedback=f"{first} 아래 꼬리질문으로 한 걸음 더 생각해 보세요.",
        followup_question=fallback_followup(target, results),
    )


def evaluate(question: Question, text: str) -> Evaluation:
    """실제 AI처럼 판정과 코칭을 한 번에 돌려줍니다. 꼬리질문 대상은 코드 규칙의 후보 1순위입니다."""
    judged = judge(question, text)
    results = scoring.verify(question, judged.items, text)
    candidates = [question.point(pid) for pid in scoring.followup_candidates(results)]
    coaching = coach(results, candidates)
    return Evaluation(
        items=judged.items,
        extras=judged.extras,
        misconceptions=judged.misconceptions,
        followup_point_id=coaching.point_id,
        followup_question=coaching.followup_question,
        feedback=coaching.feedback,
    )


def judge_followup(point: Point, text: str) -> FollowupJudgment:
    status, quote = judge_point(point, text)
    return FollowupJudgment(status=status, quote=quote)


def variant(question: Question, seed: int) -> Variant:
    """상황 변형 질문: 직접 써 둔 시나리오 중 seed로 하나를 고릅니다 (같은 세션·문항이면 항상 같은 문장)."""
    return Variant(text=pick_scenario(question, seed))
