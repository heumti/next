from datetime import datetime, timezone
import logging
from typing import Optional

from app.core.config import get_settings
from app.core.openai_client import get_openai_client
from app.db.user_cache_db import read_user_login_state
from app.schemas.assistant import (
    AssistantChatResponse,
    AssistantGreetingResponse,
    ChatHistoryItem,
)
from app.schemas.news import TodayNewsResponse
from app.schemas.weather import TodayWeatherResponse

logger = logging.getLogger(__name__)

LONG_ABSENCE_DAYS = 3

DEFAULT_QUICK_REPLIES = [
    "오늘 날씨와 옷차림 추천해줘",
    "오늘 주요 뉴스 핵심만 요약해줘",
    "어떤 AI 서비스를 이용할 수 있어?",
]


def _parse_iso_utc(raw: Optional[str]) -> Optional[datetime]:
    if not raw:
        return None
    try:
        dt = datetime.fromisoformat(raw.replace("Z", "+00:00"))
        if dt.tzinfo is None:
            dt = dt.replace(tzinfo=timezone.utc)
        return dt.astimezone(timezone.utc)
    except Exception:
        return None


def evaluate_login_status(user_id: int) -> tuple[str, Optional[int]]:
    """Determine whether the current session is first_login, long_absence (>=3 days), or returning."""
    state = read_user_login_state(user_id)
    if state is None or not state.get("previous_login_at"):
        return ("first_login", None)

    prev_dt = _parse_iso_utc(state.get("previous_login_at"))
    cur_dt = _parse_iso_utc(state.get("current_login_at")) or datetime.now(timezone.utc)
    if prev_dt is None:
        return ("first_login", None)

    delta_days = max(0, (cur_dt - prev_dt).days)
    if delta_days >= LONG_ABSENCE_DAYS:
        return ("long_absence", delta_days)
    return ("returning", delta_days)


def _format_weather_brief(weather: TodayWeatherResponse) -> str:
    if weather.error or weather.temperature_c is None:
        return f"{weather.resolved_location or weather.city} 날씨 정보를 확인 중입니다."
    minmax = ""
    if weather.temp_min_c is not None and weather.temp_max_c is not None:
        minmax = f"(최저 {weather.temp_min_c:.1f}°C / 최고 {weather.temp_max_c:.1f}°C)"
    advice = f" {weather.advice}" if weather.advice else ""
    return (
        f"현재 {weather.resolved_location} 날씨는 {weather.condition}, "
        f"기온 {weather.temperature_c:.1f}°C{minmax}입니다.{advice}"
    )


def _extract_news_highlights(news: TodayNewsResponse, limit: int = 2) -> list[str]:
    if news.error or not news.items:
        return []
    return [item.title.strip() for item in news.items[:limit] if item.title and item.title.strip()]


def _compose_fallback_greeting(
    user_name: str,
    login_status: str,
    days_since_last_login: Optional[int],
    weather_brief: str,
    news_highlights: list[str],
) -> str:
    if login_status == "first_login":
        opening = (
            f"안녕하세요, {user_name}님! 처음 방문해 주셔서 진심으로 환영합니다. "
            f"저는 {user_name}님의 업무와 창작을 돕는 AI 비서입니다."
        )
    elif login_status == "long_absence" and days_since_last_login is not None:
        opening = (
            f"오랜만입니다, {user_name}님! 무려 {days_since_last_login}일 만에 다시 찾아주셨네요. "
            f"그동안 평안하셨나요? 못 보신 사이 주요 소식들을 미리 챙겨 두었습니다."
        )
    else:
        opening = f"안녕하세요, {user_name}님! 다시 찾아주셔서 반갑습니다."

    if news_highlights:
        joined = " / ".join(f"「{title}」" for title in news_highlights[:2])
        news_line = f"오늘 주요 뉴스로는 {joined} 소식이 올라와 있습니다."
    else:
        news_line = "오늘의 주요 뉴스도 대시보드 하단에서 바로 확인하실 수 있습니다."

    return f"{opening}\n{weather_brief}\n{news_line}\n무엇을 도와 드릴까요?"


async def generate_secretary_greeting(
    user_id: int,
    user_name: str,
    weather: TodayWeatherResponse,
    news: TodayNewsResponse,
) -> AssistantGreetingResponse:
    login_status, days_since = evaluate_login_status(user_id)
    weather_brief = _format_weather_brief(weather)
    news_highlights = _extract_news_highlights(news, limit=2)

    client = get_openai_client()
    settings = get_settings()

    fallback_text = _compose_fallback_greeting(
        user_name=user_name,
        login_status=login_status,
        days_since_last_login=days_since,
        weather_brief=weather_brief,
        news_highlights=news_highlights,
    )

    if settings.OPENAI_MOCK_MODE:
        greeting_text = fallback_text
    else:
        if login_status == "first_login":
            visit_context = "사용자가 이 포털에 처음 로그인했습니다. 첫 방문을 따뜻하게 환영하고 비서로서 간단히 소개하세요."
        elif login_status == "long_absence":
            visit_context = (
                f"사용자가 {days_since}일 만에 오랜만에 다시 로그인했습니다. "
                f"{days_since}일 만의 재방문을 반갑게 맞이하고 안부를 물어보세요."
            )
        else:
            visit_context = "사용자가 최근에도 자주 방문하고 있습니다. 자연스럽고 친근하게 인사하세요."

        news_text = (
            "\n".join(f"- {t}" for t in news_highlights)
            if news_highlights
            else "- (뉴스 헤드라인 없음)"
        )
        try:
            raw = await client.chat_completion(
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "당신은 Next App Portal의 친절하고 유능한 한국어 AI 비서입니다.\n"
                            "사용자가 로그인했을 때 3~4문장의 간결하고 따뜻한 브리핑 인사를 작성하세요.\n"
                            "필수 포함 사항:\n"
                            "1) 방문 상태(첫 방문 / 며칠 만의 재방문 / 일반 방문)에 맞는 자연스러운 인사\n"
                            "2) 제공된 현재 날씨 정보에 대한 짧은 언급\n"
                            "3) 제공된 오늘의 주요 뉴스 헤드라인 1~2개에 대한 짧은 언급\n"
                            '4) 마지막 문장은 반드시 "무엇을 도와 드릴까요?"로 마무리하세요.'
                        ),
                    },
                    {
                        "role": "user",
                        "content": (
                            f"사용자 이름: {user_name}\n"
                            f"방문 상태: {visit_context}\n"
                            f"현재 날씨 정보: {weather_brief}\n"
                            f"오늘의 주요 뉴스:\n{news_text}"
                        ),
                    },
                ],
                temperature=0.6,
            )
            cleaned = (raw or "").strip()
            if cleaned:
                if "무엇을 도와" not in cleaned:
                    cleaned = f"{cleaned}\n무엇을 도와 드릴까요?"
                greeting_text = cleaned
            else:
                greeting_text = fallback_text
        except Exception:
            greeting_text = fallback_text

    return AssistantGreetingResponse(
        greeting=greeting_text,
        login_status=login_status,
        days_since_last_login=days_since,
        weather_brief=weather_brief,
        news_highlights=news_highlights,
        quick_replies=list(DEFAULT_QUICK_REPLIES),
        provider=client.provider,
        model=client.default_model,
    )


async def generate_secretary_chat_reply(
    user_name: str,
    message: str,
    history: list[ChatHistoryItem],
    weather: TodayWeatherResponse,
    news: TodayNewsResponse,
    service_names: list[str],
) -> AssistantChatResponse:
    client = get_openai_client()
    settings = get_settings()
    weather_brief = _format_weather_brief(weather)
    news_highlights = _extract_news_highlights(news, limit=5)

    if settings.OPENAI_MOCK_MODE:
        q = message.strip()
        if any(k in q for k in ("날씨", "기온", "강수", "비 오", "비가", "비 소식", "우산", "옷차림")):
            reply = f"{user_name}님, 오늘 날씨 안내드립니다. {weather_brief} 추가로 궁금한 지역 날씨가 있으시면 말씀해 주세요!"
        elif any(k in q for k in ("뉴스", "기사", "소식", "헤드라인")):
            if news_highlights:
                items_str = "\n".join(f"• {t}" for t in news_highlights[:3])
                reply = f"{user_name}님, 오늘 주요 뉴스 핵심 헤드라인입니다:\n{items_str}\n관심 있는 기사는 대시보드 '오늘의 뉴스'에서 원문을 확인하실 수 있습니다."
            else:
                reply = f"{user_name}님, 현재 표시할 뉴스 헤드라인이 아직 준비되지 않았습니다. 대시보드의 '오늘의 뉴스' 새로고침을 눌러 확인해 주세요."
        elif any(k in q for k in ("서비스", "기능", "스토리", "도움", "할 수")):
            svc_str = ", ".join(service_names[:4]) if service_names else "AI 스토리 확장 및 트리 편집기"
            reply = (
                f"{user_name}님, 현재 포털에서는 {svc_str} 등의 서비스를 이용하실 수 있습니다. "
                f"특히 스토리북 스튜디오에서는 자동 3단계 스토리 확장과 삽화 생성도 지원합니다. 어떤 작업부터 시작해 볼까요?"
            )
        else:
            reply = (
                f"{user_name}님, \"{q}\"에 대해 확인했습니다. "
                f"필요하시면 오늘 날씨·뉴스 요약이나 포털의 AI 서비스 안내를 도와드릴 수 있습니다. 추가로 무엇을 도와 드릴까요?"
            )
        return AssistantChatResponse(
            reply=reply,
            provider=client.provider,
            model=client.default_model,
        )

    news_block = "\n".join(f"- {t}" for t in news_highlights) if news_highlights else "- 없음"
    services_block = ", ".join(service_names) if service_names else "스토리북 스튜디오 (스토리 확장 및 트리 편집기)"

    messages: list[dict[str, str]] = [
        {
            "role": "system",
            "content": (
                f"당신은 Next App Portal에서 {user_name}님을 돕는 친절하고 간결한 한국어 AI 비서입니다.\n"
                f"현재 참고 정보:\n"
                f"- 오늘의 날씨: {weather_brief}\n"
                f"- 오늘의 주요 뉴스:\n{news_block}\n"
                f"- 이용 가능한 포털 AI 서비스: {services_block}\n"
                "사용자의 질문에 정확하고 공손하게 2~5문장 내외로 답변하세요."
            ),
        }
    ]
    for item in history[-8:]:
        messages.append({"role": item.role, "content": item.content})
    messages.append({"role": "user", "content": message.strip()})

    try:
        raw = await client.chat_completion(messages=messages, temperature=0.7)
        reply_text = (raw or "").strip() or f"{user_name}님, 요청하신 내용을 처리하는 데 잠시 지연이 있었습니다. 다시 한 번 말씀해 주시겠어요?"
    except Exception as exc:
        logger.warning(
            "Assistant chat completion failed (provider=%s, model=%s): %s: %s",
            client.provider,
            client.default_model,
            type(exc).__name__,
            exc,
        )
        detail = str(exc).strip().replace("\n", " ")[:160]
        err_label = f"{type(exc).__name__}: {detail}" if detail else type(exc).__name__
        reply_text = (
            f"{user_name}님, 현재 AI 모델({client.default_model}) 응답 중 일시적인 오류가 발생했습니다. "
            f"잠시 후 다시 시도하거나 메인 화면의 AI 모델 설정을 확인해 주세요. ({err_label})"
        )

    return AssistantChatResponse(
        reply=reply_text,
        provider=client.provider,
        model=client.default_model,
    )
