"""AI에게 보낼 글. AI는 코드가 정한 점수·키워드를 '문장으로 풀어 쓰는' 일만 한다."""

from datetime import date
from typing import Optional

from . import saju
from .period import WEEKDAYS, Period, average, day_label
from .schema import Lucky, Scores
from .tarot import Drawn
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


def eul_reul(word: str) -> str:
    """목적격 조사 을/를: '세상을 비추는 태양'을, '큰 나무'를. 따옴표·괄호는 건너뛰고 마지막 한글로 판단한다."""
    last = next((c for c in reversed(word) if "가" <= c <= "힣"), "")
    return word + ("을" if last and (ord(last) - 0xAC00) % 28 else "를")


def describe_scores(scores: Scores) -> str:
    """총운은 '82/100 (좋음)', 나머지는 '4/5'. AI가 단계 이름을 보고 말투를 맞추게 한다."""
    parts = [f"총운 {scores.overall}/100 ({scores.overall_label})"]
    parts += [f"{_LABELS[k]} {getattr(scores, k)}/5" for k in ("work", "relation", "rest")]
    return ", ".join(parts)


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
    quoted = f"'{image}'"
    return (
        f"{day.hangul} 일주인 당신은 {eul_reul(quoted)} 닮았어요. {rel.description} "
        f"오늘의 키워드는 '{lucky.keyword}', 행운의 색은 {ieyo(lucky.color)}."
    )


# AI 호출이 실패했을 때 쓰는 미리 써 둔 문장. 총운 점수 구간마다 하나씩.
# 호칭은 AI 지시와 같게 '○○자리님,'으로 맞춘다.
_FALLBACK_BY_OVERALL = {
    5: "{name}님, 오늘은 기분 좋은 흐름이 이어지는 날이에요. 하고 싶었던 일을 하나 시작해 보세요.",
    4: "{name}님, 오늘은 차분하게 해 나가면 좋은 결과가 따라오는 날이에요. 작은 성취를 챙겨 보세요.",
    3: "{name}님, 오늘은 무난하게 흘러가는 날이에요. 중간중간 쉬는 시간을 꼭 챙겨 주세요.",
    2: "{name}님, 오늘은 속도를 조금 늦춰도 괜찮은 날이에요. 무리하지 말고 쉬어 가요.",
    # 가장 낮은 단계도 '나쁜 날'이 아니라 '나를 돌보는 날'로 말한다 (불안을 주지 않는 원칙).
    1: "{name}님, 오늘은 나를 돌보는 데 마음을 쓰기 좋은 날이에요. 해야 할 일은 줄이고 따뜻한 쉼을 챙겨 보세요.",
}


def fallback_message(sign_name: str, scores: Scores, lucky: Lucky) -> str:
    base = _FALLBACK_BY_OVERALL[scores.overall_grade].format(name=sign_name)
    return f"{base} 오늘의 키워드는 '{lucky.keyword}', 행운의 색은 {ieyo(lucky.color)}."


# ---------- 주간·월간 운세 (설계서 §14-4) ----------
# 일간 규칙을 그대로 쓰고, '오늘'만 '이번 기간'으로 바꾼다. 날짜는 코드가 고른 날만 말하게 해
# AI가 "목요일이 특히 좋아요"처럼 근거 없는 날을 새로 만들지 못하게 막는다.
PERIOD_SYSTEM_PROMPT = (
    SYSTEM_PROMPT.replace("'오늘의 운세' 글쓴이", "'주간·월간 운세' 글쓴이")
    .replace("오늘의 키워드는", "기간의 키워드는")
    .replace(
        "- 결과는",
        "- 날짜·요일은 주어진 '힘내기 좋은 날'과 '쉬어 가기 좋은 날'만 말하고, 다른 날을 새로 골라 말하지 않습니다.\n"
        "- 첫 문장에서 기간(이번 주·다음 달 등)을 한 번 말합니다.\n- 결과는",
    )
)

_FLOW_BY_OVERALL = {
    5: "기분 좋은 흐름이 이어져요.",
    4: "차분히 해 나가면 좋은 결과가 따라와요.",
    3: "무난하게 흘러가요. 중간중간 쉬는 시간을 꼭 챙겨 주세요.",
    2: "속도를 조금 늦춰도 괜찮아요. 무리하지 말고 쉬어 가요.",
    1: "해야 할 일은 줄이고 나를 돌보는 시간을 넉넉히 챙겨 주세요.",
}


def _topic(label: str) -> str:
    """'이번 주는' / '이번 달은': 주는 받침이 없고 달은 받침(ㄹ)이 있다."""
    return label + ("는" if label.endswith("주") else "은")


def _days(ds: list[date]) -> str:
    return ", ".join(day_label(d) for d in ds)


def _flow_lines(p: Period, overall_by_day: list[tuple[date, int]]) -> str:
    """주간은 요일별, 월간은 7일 묶음별 총운 흐름 (월간 30일을 다 보내면 길고, AI가 날짜를 집어내기 쉽다)."""
    if p.kind == "week":
        return "요일별 총운: " + ", ".join(f"{WEEKDAYS[d.weekday()]} {v}/100" for d, v in overall_by_day)
    parts = []
    for i in range(0, len(overall_by_day), 7):
        chunk = overall_by_day[i : i + 7]
        parts.append(f"{chunk[0][0].day}~{chunk[-1][0].day}일 평균 {average([v for _, v in chunk])}/100")
    return "구간별 총운: " + ", ".join(parts)


def _period_lines(p: Period, overall_by_day, scores: Scores, lucky: Lucky, best, rest) -> str:
    return (
        f"기간: {p.label} ({day_label(p.start)} ~ {day_label(p.end)})\n"
        f"{_flow_lines(p, overall_by_day)}\n"
        f"기간 점수: {describe_scores(scores)}\n"
        f"힘내기 좋은 날: {_days(best)} / 쉬어 가기 좋은 날: {_days(rest)}\n"
        f"행운의 색: {lucky.color}, 행운의 숫자: {lucky.number}, 기간의 키워드: {lucky.keyword}\n"
    )


def build_zodiac_period_messages(
    sign: Sign, p: Period, overall_by_day, scores: Scores, lucky: Lucky, best, rest
) -> list[dict[str, str]]:
    user = (
        f"별자리: {sign.name}\n"
        + _period_lines(p, overall_by_day, scores, lucky, best, rest)
        + f"호칭: 첫 문장을 '{sign.name}님,'으로 시작해 주세요.\n"
        f"위 내용으로 {p.label} 운세를 써 주세요."
    )
    return [{"role": "system", "content": PERIOD_SYSTEM_PROMPT}, {"role": "user", "content": user}]


def build_saju_period_messages(
    day: saju.Pillar, p: Period, overall_by_day, scores: Scores, lucky: Lucky, best, rest, top: saju.Relation, top_days: int
) -> list[dict[str, str]]:
    image, keywords = saju.STEM_PROFILE[day.stem]
    user = (
        f"나의 일주: {day.hangul}({day.hanja}), 일간 오행 {saju.ELEMENT_LABEL[day.element]}·{day.yin_yang}\n"
        f"일간의 이미지: {image}, 성향 키워드: {', '.join(keywords)}\n"
        f"기간에 가장 많은 날: {top.label} {top_days}일 — {top.description}\n"
        + _period_lines(p, overall_by_day, scores, lucky, best, rest)
        + f"호칭: 첫 문장을 '{day.hangul} 일주인 당신은'으로 시작해 주세요.\n"
        f"이어서 {p.label}의 흐름과 한 줄 조언을 써 주세요."
    )
    return [{"role": "system", "content": PERIOD_SYSTEM_PROMPT}, {"role": "user", "content": user}]


def _period_tail(p: Period, best, rest, lucky: Lucky) -> str:
    return (
        f"{_days(best)}에는 힘을 내 보고, {_days(rest)}에는 쉬어 가 보세요. "
        f"{p.label}의 키워드는 '{lucky.keyword}', 행운의 색은 {ieyo(lucky.color)}."
    )


def period_fallback_message(sign_name: str, p: Period, scores: Scores, lucky: Lucky, best, rest) -> str:
    flow = _FLOW_BY_OVERALL[scores.overall_grade]
    return f"{sign_name}님, {_topic(p.label)} {flow} " + _period_tail(p, best, rest, lucky)


def saju_period_fallback_message(
    day: saju.Pillar, p: Period, lucky: Lucky, best, rest, top: saju.Relation, top_days: int
) -> str:
    image, _ = saju.STEM_PROFILE[day.stem]
    quoted = f"'{image}'"
    # 관계 이름은 모두 '…날'로 끝나 받침(ㄹ)이 있으므로 '이'를 붙인다.
    return (
        f"{day.hangul} 일주인 당신은 {eul_reul(quoted)} 닮았어요. {p.label}에는 '{top.label}'이 {top_days}일로 가장 많아요. "
        + _period_tail(p, best, rest, lucky)
    )


# ---------- 타로 (설계서 §11-4) ----------
# 운세용 SYSTEM_PROMPT와 금지 규칙은 같고, 길이·호칭·역방향 표현만 다르다.
# 실제 AI 점검(2026-12-09)에서 나온 문제를 규칙으로 막는다:
# 지시보다 긴 글(5~6문장), 화면 카드 칸에 이미 있는 영문 이름·'정방향' 표기·뜻 문구를 그대로 되풀이.
TAROT_SYSTEM_PROMPT = """당신은 직장인의 쉬는 시간에 읽히는 '오늘의 타로' 풀이를 쓰는 글쓴이입니다.
- 다정하고 가벼운 말투(해요체)로 씁니다.
- 문장 수는 사용자가 지정한 수를 정확히 지킵니다. 더 쓰지 않습니다.
- 첫 문장은 '오늘 당신에게 온 카드는'으로 시작합니다.
- 화면에 카드 이름·방향·뜻이 따로 보이므로, 그 내용을 되풀이하지 말고 '오늘 어떻게 지내면 좋을지'로 풀어 씁니다.
  - 영문 카드 이름을 쓰지 않습니다.
  - '정방향', '역방향'이라는 말을 쓰지 않습니다.
  - 주어진 뜻 문장을 그대로 옮겨 쓰지 않습니다.
- 주어진 카드와 방향을 바꾸거나 새 카드를 만들지 않습니다. 주어진 뜻과 키워드 안에서 풀어 씁니다.
- 역방향 카드는 '막힘·실패'가 아니라 '속도를 늦추고 점검할 때'로 풀어 씁니다.
- 글쓴이 자신을 드러내는 1인칭 표현(저는, 제가, ~볼게요, ~할게요, ~추천할게요, ~바랄게요)을 쓰지 않습니다.
- 불안을 주는 표현(사고, 질병, 금전 손실, 이별·실패 단정)을 쓰지 않습니다.
- 투자·의료·법률 판단으로 읽힐 수 있는 조언을 하지 않습니다.
- 결과는 {"message": "..."} 형식의 JSON으로만 답합니다."""

# 문장 구성을 방식마다 고정한다. '3~4문장'처럼 범위를 주면 실제 AI가 윗값을 넘기는 일이 잦았다.
_TAROT_SHAPE = {
    1: "정확히 3문장, 150자 안팎으로 써 주세요. (1) 카드 소개 (2) 오늘의 흐름 (3) 작은 행동 제안",
    3: "정확히 5문장, 250자 안팎으로 써 주세요. (1) 세 카드 소개 (2) 지금 (3) 조언 (4) 흐름 (5) 한 줄 정리",
}


def _short_name(drawn: Drawn) -> str:
    # '죽음 — 끝과 새 시작'처럼 부제가 붙은 이름은 문장 안에서는 앞부분만 쓴다.
    return drawn.card.name.split(" — ")[0]


def _card_line(d: Drawn) -> str:
    c = d.card
    keywords = c.rev_keywords if d.reversed else c.up_keywords
    meaning = c.rev_meaning if d.reversed else c.up_meaning
    # 영문 이름은 보내지 않는다(보내면 문장에 그대로 옮겨 쓴다). 방향은 해석에 필요해서 보낸다.
    return (
        f"- {d.position_label}: {_short_name(d)}, {'역방향(점검할 때)' if d.reversed else '정방향'}, "
        f"키워드 {', '.join(keywords)}, 뜻: {meaning}"
    )


def build_tarot_messages(topic_label: str, drawn: list[Drawn]) -> list[dict[str, str]]:
    # 사용자 번호(카드를 섞는 데 쓴 값)는 보내지 않는다. 문장을 쓰는 데 필요한 것은 카드뿐이다.
    user = (
        f"주제: {topic_label}\n"
        f"카드 {len(drawn)}장:\n" + "\n".join(_card_line(d) for d in drawn) + "\n"
        f"위 카드로 '{topic_label}' 주제의 오늘의 타로 풀이를 {_TAROT_SHAPE[len(drawn)]}"
    )
    return [{"role": "system", "content": TAROT_SYSTEM_PROMPT}, {"role": "user", "content": user}]


def _meaning(d: Drawn) -> str:
    return d.card.rev_meaning if d.reversed else d.card.up_meaning


def _label(d: Drawn) -> str:
    return _short_name(d) + (" 역방향" if d.reversed else "")


def tarot_fallback_message(drawn: list[Drawn]) -> str:
    """AI가 실패했을 때: 카드 뜻과 조언 문구를 자리 순서대로 잇는다."""
    if len(drawn) == 1:
        d = drawn[0]
        return f"오늘 당신에게 온 카드는 {ieyo(_label(d))}. 지금은 {ieyo(_meaning(d))}. {d.card.advice_for(d.reversed)}"
    now, advice, flow = drawn
    return (
        f"오늘 당신에게 온 카드는 지금 {_label(now)}, 조언 {_label(advice)}, 흐름 {ieyo(_label(flow))}. "
        f"지금은 {ieyo(_meaning(now))}. {advice.card.advice_for(advice.reversed)} "
        f"앞으로의 흐름은 {ieyo(_meaning(flow))}."
    )


# ---------- 주간·월간 타로 (설계서 §20) ----------
# 오늘 타로 규칙을 그대로 쓰고 '오늘'만 기간으로 바꾼다. 타로에는 날짜별 점수가 없으므로 요일·날짜를 지어내지 못하게 막는다.
TAROT_PERIOD_SYSTEM_PROMPT = (
    TAROT_SYSTEM_PROMPT.replace("'오늘의 타로' 풀이", "'주간·월간 타로' 풀이")
    .replace("- 첫 문장은 '오늘 당신에게 온 카드는'으로 시작합니다.", "- 첫 문장은 사용자가 지정한 말로 시작합니다.")
    .replace("'오늘 어떻게 지내면 좋을지'", "'그 기간을 어떻게 지내면 좋을지'")
    .replace("- 결과는", "- '오늘'이라는 말을 쓰지 않고, 특정 날짜나 요일을 골라 말하지 않습니다.\n- 결과는")
)

_TAROT_PERIOD_SHAPE = {
    1: "정확히 3문장, 150자 안팎으로 써 주세요. (1) 카드 소개 (2) 기간의 흐름 (3) 작은 행동 제안",
    3: "정확히 5문장, 250자 안팎으로 써 주세요. (1) 세 카드 소개 (2) 초반 (3) 중반 (4) 후반 (5) 한 줄 정리",
}


def _tarot_opening(p: Period) -> str:
    return f"{p.label}에 당신에게 온 카드는"


def build_tarot_period_messages(topic_label: str, p: Period, drawn: list[Drawn]) -> list[dict[str, str]]:
    user = (
        f"기간: {p.label}\n주제: {topic_label}\n"
        f"카드 {len(drawn)}장:\n" + "\n".join(_card_line(d) for d in drawn) + "\n"
        f"첫 문장을 '{_tarot_opening(p)}'으로 시작해 주세요.\n"
        f"위 카드로 '{topic_label}' 주제의 {p.label} 타로 풀이를 {_TAROT_PERIOD_SHAPE[len(drawn)]}"
    )
    return [{"role": "system", "content": TAROT_PERIOD_SYSTEM_PROMPT}, {"role": "user", "content": user}]


def _advice_for_period(d: Drawn, p: Period) -> str:
    """카드 조언 문구는 '오늘'을 기준으로 써 두었다. 주간·월간에서는 기간 이름으로 바꿔 쓴다."""
    text = d.card.advice_for(d.reversed)
    # 순서가 중요하다: 조사가 붙은 말을 먼저 바꾸고, 남은 '오늘 '을 마지막에 바꾼다.
    for old, new in (("오늘은", "에는"), ("오늘의", "의"), ("오늘만", "만"), ("오늘 일정", " 일정"), ("오늘 ", "에 ")):
        text = text.replace(old, p.label + new)
    return text


def tarot_period_fallback_message(p: Period, drawn: list[Drawn]) -> str:
    if len(drawn) == 1:
        d = drawn[0]
        return f"{_tarot_opening(p)} {ieyo(_label(d))}. {_topic(p.label)} {ieyo(_meaning(d))}. {_advice_for_period(d, p)}"
    early, middle, late = drawn
    return (
        f"{_tarot_opening(p)} 초반 {_label(early)}, 중반 {_label(middle)}, 후반 {ieyo(_label(late))}. "
        f"초반은 {ieyo(_meaning(early))}. 중반은 {ieyo(_meaning(middle))}. 후반은 {ieyo(_meaning(late))}. "
        f"{_advice_for_period(early, p)}"
    )
