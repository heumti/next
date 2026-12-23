"""코드 점검 탭의 Mock 모드 응답. 테스트는 실제 AI를 부르지 않으므로 여기서 결정적으로 만듭니다 (설계서 §13-5).

- opinions: 고른 범위 안 첫 번째 내용 있는 줄에 '읽기 쉬움' 의견 하나 (그 줄을 그대로 snippet으로 써서 코드 확인을 통과)
- tailored: 확정 지적마다 "N번째 줄이 해당돼요"
- self_feedback: 확정 지적과 같은 곳이면 reason_ok, 아니면 valid
"""

from typing import Optional

from .review_rules import Finding
from .schema import AIOpinion, ReviewAI, SelfFeedback, TailoredNote


def review(code_lines: list[str], findings: list[Finding], self_notes: list[tuple[int, str, bool]],
           rng: Optional[tuple[int, int]] = None) -> ReviewAI:
    lo, hi = rng or (1, len(code_lines))
    opinions = []
    for number, line in enumerate(code_lines, start=1):
        if lo <= number <= hi and line.strip():
            opinions.append(AIOpinion(
                category="readability", severity="note", line_start=number, line_end=number,
                snippet=line.strip()[:40],
                title="이 부분에 무엇을 하는 코드인지 짧은 설명을 붙여 보세요",
                impact="나중에 다시 읽거나 다른 사람이 볼 때 의도를 빨리 알 수 있어요.",
                direction="함수와 변수 이름을 하는 일이 드러나게 짓고, 꼭 필요한 곳에만 '왜'를 적는 주석을 다세요.",
                example="# 가입한 지 30일이 지난 회원만 고릅니다",
            ))
            break
    tailored = [TailoredNote(rule_id=f.rule.id, text=f"이 코드에서는 {f.spans[0][0]}번째 줄이 해당돼요.") for f in findings]
    feedback = [
        SelfFeedback(index=i, verdict="reason_ok" if matched else "valid",
                     text="이유도 잘 짚으셨어요." if matched else "살펴볼 만한 곳을 잘 고르셨어요.")
        for i, (_line, _note, matched) in enumerate(self_notes)
    ]
    return ReviewAI(opinions=opinions, tailored=tailored, self_feedback=feedback)
