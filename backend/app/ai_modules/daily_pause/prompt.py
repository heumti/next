"""AI에게 보낼 글. AI는 코드가 정한 점수·키워드를 '문장으로 풀어 쓰는' 일만 한다."""

from typing import Optional

from . import saju
from .schema import Lucky, Scores
from .zodiac import Sign

# 실제 AI 점검(2026-12-08)에서 나온 문제를 규칙으로 막는다:
# 5문장 이상, 호칭이 제각각, 1인칭("볼게요"), 행운의 숫자를 억지로 문장에 넣기("17번째 발걸음").
SYSTEM_PROMPT = """당신은 직장인의 쉬는 시간에 읽히는 '오늘의 운세' 글쓴이입니다.
- 다정하고 가벼운 말투(해요체)로 씁니다.
- 반드시 3문장 또는 4문장으로, 전체 180자 안팎으로 씁니다. 5문장 이상은 쓰지 않습니다.
- 첫 문장은 사용자가 지정한 호칭으로 시작합니다.
- 글쓴이 자신을 드러내는 1인칭 표현(저는, 제가, ~볼게요, ~할게요, ~추천할게요, ~바랄게요)을 쓰지 않습니다.
- 주어진 점수와 행운 항목을 바꾸거나 새 점수를 만들지 않습니다. 점수 숫자는 문장에 쓰지 않습니다.
- 행운의 숫자는 억지로 문장에 넣지 않습니다. 화면에 따로 보여 주므로 쓰지 않아도 됩니다.
- 오늘의 키워드는 한 번 자연스럽게 녹여 씁니다.
- 불안을 주는 표현(사고, 질병, 금전 손실, 이별·실패 단정)을 쓰지 않습니다.
- 투자·의료·법률 판단으로 읽힐 수 있는 조언을 하지 않습니다.
- 점수가 낮은 항목은 '쉬어 가기 좋은 날'처럼 부드럽게 표현합니다.
- 결과는 {"message": "..."} 형식의 JSON으로만 답합니다."""

_LABELS = {"overall": "총운", "work": "일", "relation": "관계", "rest": "휴식"}


def ieyo(word: str) -> str:
    """'이에요/예요'를 받침에 맞춰 붙인다: 레몬색이에요, 피치예요.

    한글 음절은 (글자 코드 - 0xAC00) % 28 이 0이면 받침이 없다.
    한글이 아니면(영문 등) 소리를 알 수 없어 '이에요'로 둔다.
    """
    last = word[-1] if word else ""
    if "가" <= last <= "힣":
        return word + ("이에요" if (ord(last) - 0xAC00) % 28 else "예요")
    return word + "이에요"


def describe_scores(scores: Scores) -> str:
    return ", ".join(f"{_LABELS[k]} {v}/5" for k, v in scores.model_dump().items())


def build_zodiac_messages(sign: Sign, scores: Scores, lucky: Lucky) -> list[dict[str, str]]:
    # 생년월일 자체는 AI에게 보내지 않는다: 문장을 쓰는 데 필요한 것은 별자리 이름뿐이다.
    user = (
        f"별자리: {sign.name}\n"
        f"오늘의 점수: {describe_scores(scores)}\n"
        f"행운의 색: {lucky.color}, 행운의 숫자: {lucky.number}, 오늘의 키워드: {lucky.keyword}\n"
        f"호칭: 첫 문장을 '{sign.name}님,'으로 시작해 주세요.\n"
        "위 내용으로 오늘의 운세를 써 주세요."
    )
    return [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}]


def build_saju_messages(
    day: saju.Pillar,
    hour: Optional[saju.Pillar],
    today: saju.Pillar,
    rel: saju.Relation,
    scores: Scores,
    lucky: Lucky,
) -> list[dict[str, str]]:
    # 별자리와 마찬가지로 생년월일은 보내지 않고, 계산된 일주만 보낸다.
    image, keywords = saju.STEM_PROFILE[day.stem]
    hour_line = f"시주: {hour.hangul}({hour.hanja})\n" if hour else ""
    user = (
        f"나의 일주: {day.hangul}({day.hanja}), 일간 오행 {saju.ELEMENT_LABEL[day.element]}·{day.yin_yang}\n"
        f"일간의 이미지: {image}, 성향 키워드: {', '.join(keywords)}\n"
        f"{hour_line}"
        f"오늘의 일진: {today.hangul}({today.hanja}), 오늘과 나의 관계: {rel.label} — {rel.description}\n"
        f"오늘의 점수: {describe_scores(scores)}\n"
        f"행운의 색: {lucky.color}, 행운의 숫자: {lucky.number}, 오늘의 키워드: {lucky.keyword}\n"
        f"호칭: 첫 문장을 '{day.hangul} 일주인 당신은'으로 시작해, 일주의 성향을 이미지에 빗대어 소개해 주세요.\n"
        "이어서 오늘의 흐름과 한 줄 조언을 써 주세요."
    )
    return [{"role": "system", "content": SYSTEM_PROMPT}, {"role": "user", "content": user}]


def saju_fallback_message(day: saju.Pillar, rel: saju.Relation, lucky: Lucky) -> str:
    image, _ = saju.STEM_PROFILE[day.stem]
    return (
        f"{day.hangul} 일주인 당신은 '{image}'를 닮았어요. {rel.description} "
        f"오늘의 키워드는 '{lucky.keyword}', 행운의 색은 {ieyo(lucky.color)}."
    )


# AI 호출이 실패했을 때 쓰는 미리 써 둔 문장. 총운 점수 구간마다 하나씩.
# 호칭은 AI 지시와 같게 '○○자리님,'으로 맞춘다.
_FALLBACK_BY_OVERALL = {
    5: "{name}님, 오늘은 기분 좋은 흐름이 이어지는 날이에요. 하고 싶었던 일을 하나 시작해 보세요.",
    4: "{name}님, 오늘은 차분하게 해 나가면 좋은 결과가 따라오는 날이에요. 작은 성취를 챙겨 보세요.",
    3: "{name}님, 오늘은 무난하게 흘러가는 날이에요. 중간중간 쉬는 시간을 꼭 챙겨 주세요.",
    2: "{name}님, 오늘은 속도를 조금 늦춰도 괜찮은 날이에요. 무리하지 말고 쉬어 가요.",
}


def fallback_message(sign_name: str, scores: Scores, lucky: Lucky) -> str:
    base = _FALLBACK_BY_OVERALL.get(scores.overall, _FALLBACK_BY_OVERALL[3]).format(name=sign_name)
    return f"{base} 오늘의 키워드는 '{lucky.keyword}', 행운의 색은 {ieyo(lucky.color)}."
