import re
import uuid
from datetime import datetime, timezone
from typing import Any

from fastapi import HTTPException, status

from app.ai_modules.picture_diary.paragraphs import normalize_entry_date, split_diary_paragraphs
from app.core.config import get_settings
from app.core.openai_client import (
    _build_storyboard_svg_data_uri,
    fit_image_size_to_display,
    get_openai_client,
)
from app.db.user_cache_db import current_kst_now
from app.services.weather import fetch_today_weather

_ENTRY_ID_RE = re.compile(r"^[0-9A-Za-z_-]{1,80}$")

# On-screen illustration box of the diary editor on a desktop layout (width x max-height, px).
# Used when the client does not report its actual display size.
DIARY_DEFAULT_DISPLAY_SIZE: tuple[int, int] = (734, 380)


def _diary_image_size(client, payload: dict[str, Any]) -> str:
    """Generation size matching the illustration box the user actually sees."""
    try:
        width = float(payload.get("display_width") or 0)
        height = float(payload.get("display_height") or 0)
    except (TypeError, ValueError):
        width = height = 0
    if width <= 0 or height <= 0:
        width, height = DIARY_DEFAULT_DISPLAY_SIZE
    return fit_image_size_to_display(client.image_provider, width, height)


async def _fetch_auto_date_and_weather(user_id: int, city: str | None = None) -> dict[str, Any]:
    """Fetch current KST date (YYYY-MM-DD) and current weather string gracefully."""
    now_kst = current_kst_now()
    today_date = now_kst.strftime("%Y-%m-%d")
    settings = get_settings()
    explicit_city = (city or "").strip() or None
    fallback_city = explicit_city or settings.WEATHER_DEFAULT_CITY

    if settings.OPENAI_MOCK_MODE:
        # Fast, deterministic weather during automated mock tests (avoids slow external HTTP)
        return {
            "today_date": today_date,
            "weather_text": f"{fallback_city} · 맑음 18°C",
            "weather_condition": "맑음",
            "weather_city": fallback_city,
            "temperature_c": 18.0,
        }

    try:
        w = await fetch_today_weather(city=explicit_city, user_id=user_id)
        city_label = (w.resolved_location or w.city or fallback_city).strip()
        cond = (w.condition or "").strip()
        temp_part = f" {round(w.temperature_c)}°C" if w.temperature_c is not None else ""
        if cond and cond != "조회 실패":
            weather_text = f"{city_label} · {cond}{temp_part}"
        else:
            weather_text = f"{city_label} · 맑음"
        return {
            "today_date": today_date,
            "weather_text": weather_text,
            "weather_condition": cond if cond and cond != "조회 실패" else "맑음",
            "weather_city": city_label,
            "temperature_c": w.temperature_c,
        }
    except Exception:
        return {
            "today_date": today_date,
            "weather_text": f"{fallback_city} · 맑음",
            "weather_condition": "맑음",
            "weather_city": fallback_city,
            "temperature_c": None,
        }


async def _generate_diary_title_with_ai(
    *,
    client: Any,
    entry_date: str,
    weather: str,
    content: str,
    paragraphs: list[str],
) -> str:
    """Generate a concise Korean diary title from the content using the active text model."""
    fallback = paragraphs[0][:34].strip() if paragraphs else f"{entry_date} 그림일기"
    if get_settings().OPENAI_MOCK_MODE:
        return fallback
    try:
        raw = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": (
                        "당신은 한국어 그림일기 제목을 짓는 도우미입니다.\n"
                        "일기 본문을 읽고 핵심 사건이나 감정이 잘 드러나는 자연스러운 제목 한 줄만 작성하세요.\n"
                        "규칙: 5~18자 내외, 따옴표·괄호·마침표·'제목:' 같은 접두어·부가 설명 절대 금지."
                    ),
                },
                {
                    "role": "user",
                    "content": (
                        f"날짜: {entry_date}\n"
                        f"날씨/위치: {weather}\n"
                        f"일기 내용:\n{content[:1500]}"
                    ),
                },
            ],
            temperature=0.5,
        )
        cleaned = (raw or "").strip().splitlines()[0].strip()
        cleaned = cleaned.strip('"\'`“”‘’').strip()
        if cleaned.startswith("제목:"):
            cleaned = cleaned[3:].strip()
        cleaned = cleaned.rstrip(".!?。").strip()
        return cleaned[:34] if cleaned else fallback
    except Exception:
        return fallback


async def _build_diary_image_prompt(
    *,
    client,
    entry_date: str,
    weather: str,
    title: str,
    content: str,
) -> str:
    """Create a rich watercolor picture-diary illustration prompt from the diary content & weather."""
    excerpt = content.strip().replace("\n", " ")[:400]
    base_prompt = (
        f"Warm hand-painted watercolor picture diary illustration, cozy storybook aesthetic, "
        f"no text or letters in the image. Date: {entry_date}, Weather: {weather}. "
        f"Scene inspired by diary '{title}': {excerpt}"
    )

    settings = get_settings()
    if settings.OPENAI_MOCK_MODE:
        return base_prompt

    try:
        llm_prompt = await client.chat_completion(
            messages=[
                {
                    "role": "system",
                    "content": (
                        "You convert a Korean personal diary entry and weather into a single vivid English "
                        "illustration prompt (max 70 words) in warm watercolor picture-diary style, with NO text "
                        "or letters inside the image. Output ONLY the English prompt."
                    ),
                },
                {
                    "role": "user",
                    "content": f"날짜: {entry_date}\n날씨: {weather}\n제목: {title}\n내용:\n{content[:700]}",
                },
            ],
            temperature=0.6,
        )
        cleaned = (llm_prompt or "").strip().strip('"').strip("'")
        if cleaned and not cleaned.startswith("[Mock:"):
            return cleaned[:500]
    except Exception:
        pass
    return base_prompt


def _model_info_dict(client) -> dict[str, str]:
    return {
        "provider": client.provider,
        "model": client.default_model,
        "embedding_provider": client.embedding_provider,
        "embedding_model": client.embedding_model,
        "image_provider": client.image_provider,
        "image_model": client.image_model,
    }


SEED_TEST_DIARIES: list[dict[str, str]] = [
    {
        "slug": "seed_busan_trip",
        "entry_date": "2026-04-12",
        "weather": "부산 · 맑음 20°C",
        "title": "부산여행",
        "content": (
            "오랜만에 KTX를 타고 부산여행을 떠나 해운대 해수욕장을 따라 천천히 산책했다. "
            "푸른 바다와 따뜻한 봄바람 덕분에 기분이 한결 상쾌해졌다.\n\n"
            "저녁에는 광안리 해변 근처 식당에서 싱싱한 회와 따뜻한 돼지국밥을 먹었다. "
            "광안대교의 화려한 야경이 바다 위에 반짝이는 모습이 잊히지 않는다.\n\n"
            "돌아오는 길에 부산역에서 어묵을 사 들고 기차에 오르며 다음 바다 여행을 기약했다."
        ),
    },
    {
        "slug": "seed_jeju_trip",
        "entry_date": "2026-05-18",
        "weather": "제주 · 맑음 23°C",
        "title": "제주도 여행",
        "content": (
            "아침 일찍 비행기를 타고 제주공항에 도착해 렌터카를 빌려 제주도 여행을 시작했다. "
            "에메랄드빛 협재 해변 바다와 하얀 모래사장이 정말 아름다웠다.\n\n"
            "바다가 한눈에 내려다보이는 애월 카페에서 시원한 감귤 라떼와 디저트를 즐기며 여유로운 오후를 보냈다.\n\n"
            "해 질 무렵 성산일출봉과 오름을 산책한 뒤 흑돼지 구이로 하루를 완벽하게 마무리했다."
        ),
    },
    {
        "slug": "seed_jeju_car_accident",
        "entry_date": "2026-05-19",
        "weather": "제주 · 비 19°C",
        "title": "제주도에서 자동차 사고",
        "content": (
            "제주도 여행 둘째 날 갑자기 비가 쏟아져 해안도로 노면이 매우 미끄러웠다. "
            "렌터카를 운전해 교차로를 지나던 중 앞차가 급정거하면서 자동차 접촉 사고가 발생했다.\n\n"
            "다행히 크게 다친 사람은 없었지만 차량 앞 범퍼가 파손되어 많이 놀라고 당황스러웠다. "
            "곧바로 경찰과 렌터카 보험사에 연락해 사고 현장 사진을 찍고 보험 처리를 진행했다.\n\n"
            "빗길 운전의 위험성을 크게 깨달았고, 남은 제주도 일정에서는 더욱 천천히 안전 운전하기로 다짐했다."
        ),
    },
    {
        "slug": "seed_travel_hospital",
        "entry_date": "2026-06-07",
        "weather": "강릉 · 흐림 22°C",
        "title": "여행 중 병원 방문",
        "content": (
            "주말 여행 일정 도중 점심 식사 이후 갑자기 심한 복통과 어지럼증이 몰려왔다. "
            "일정을 계속 이어가기 어려워 낯선 여행지 근처 종합병원 응급실을 급히 방문했다.\n\n"
            "의사 선생님의 진료를 받고 급성 장염 진단을 받아 수액 링거를 맞으며 안정을 취했다. "
            "처방받은 약을 챙겨 먹으니 다행히 저녁 무렵부터 속이 조금씩 진정되었다.\n\n"
            "여행 중 갑작스럽게 병원에 가게 되어 아쉬웠지만 건강이 최우선이라는 사실을 다시 느꼈다."
        ),
    },
    {
        "slug": "seed_cold_hospital",
        "entry_date": "2026-07-03",
        "weather": "수원 · 비 24°C",
        "title": "감기로 병원 방문",
        "content": (
            "어제저녁부터 목이 칼칼하더니 오늘 아침에는 심한 기침과 콧물, 오한까지 겹쳐 몸살 감기 기운이 뚜렷했다. "
            "출근 전에 집 근처 동네 내과 병원에 방문해 진료를 받았다.\n\n"
            "체온을 재니 미열이 있어 의사 선생님이 충분한 수분 섭취와 휴식을 권하며 감기약과 해열제를 처방해 주셨다.\n\n"
            "약국에서 약을 받아 집에 돌아와 따뜻한 유자차를 마시고 이불 속에서 푹 쉬며 회복에 집중했다."
        ),
    },
]


def _embeddings_payload(
    *,
    entry_id: str,
    user_id: int,
    entry_date: str,
    weather: str,
    paragraphs: list[str],
    emb_res: dict[str, Any],
    now_iso: str,
) -> dict[str, Any]:
    """Plain `.embeddings.json` content: one vector per paragraph."""
    vectors = emb_res["vectors"]
    return {
        "entry_id": entry_id,
        "user_id": user_id,
        "entry_date": entry_date,
        "weather": weather,
        "embedding_provider": emb_res["provider"],
        "embedding_model": emb_res["embedding_model"],
        "embedding_dims": len(vectors[0]) if vectors and vectors[0] else 0,
        "paragraph_count": len(vectors),
        "paragraphs": [
            {
                "index": idx,
                "char_length": len(paragraphs[idx]) if idx < len(paragraphs) else 0,
                "vector": vec,
            }
            for idx, vec in enumerate(vectors)
        ],
        "updated_at": now_iso,
    }


def _bad_request(detail: str) -> HTTPException:
    return HTTPException(status_code=status.HTTP_400_BAD_REQUEST, detail=detail)


async def run_picture_diary(payload: dict[str, Any], user_id: int) -> dict[str, Any]:
    """Entrypoint for AI Service 09 (app-09): AI Picture Diary.

    Diaries are stored by the browser in the visitor's own PC folder (<data folder>/diary),
    encrypted there with the user's password. This backend only does the AI work:
    - init: today's date & weather + active model info
    - prepare_diary: paragraph embeddings + illustration -> diary / embeddings payloads to store
    - embed_query: paragraph embeddings of the text being written (similarity is ranked in the browser)
    - seed_test_diaries: 5 sample diaries (payloads) for cosine-similarity checks
    """
    action = str(payload.get("action") or "init").strip().lower()
    client = get_openai_client()

    if action == "init":
        raw_city = payload.get("city")
        city = str(raw_city).strip() if raw_city else None
        auto_meta = await _fetch_auto_date_and_weather(user_id, city=city)
        return {"action": "init", **auto_meta, **_model_info_dict(client)}

    if action == "embed_query":
        paragraphs = split_diary_paragraphs(str(payload.get("content") or ""))
        if not paragraphs:
            return {
                "action": "embed_query",
                "paragraphs": [],
                "vectors": [],
                "query_paragraph_count": 0,
                "embedding_dims": 0,
                **_model_info_dict(client),
            }
        emb_res = await client.create_embeddings(paragraphs, input_type="query")
        vectors = emb_res["vectors"]
        return {
            "action": "embed_query",
            "paragraphs": paragraphs,
            "vectors": vectors,
            "query_paragraph_count": len(paragraphs),
            "embedding_dims": len(vectors[0]) if vectors and vectors[0] else 0,
            "embedding_fallback_notice": emb_res.get("fallback_notice"),
            **_model_info_dict(client),
        }

    if action == "prepare_diary":
        content = str(payload.get("content") or "").strip()
        if not content:
            raise _bad_request("저장할 일기 내용을 입력해 주세요.")

        today_str = current_kst_now().strftime("%Y-%m-%d")
        entry_date = normalize_entry_date(payload.get("entry_date"), today_str)
        weather = str(payload.get("weather") or "").strip() or "맑음"
        paragraphs = split_diary_paragraphs(content)
        raw_title = str(payload.get("title") or "").strip()
        title = raw_title or await _generate_diary_title_with_ai(
            client=client,
            entry_date=entry_date,
            weather=weather,
            content=content,
            paragraphs=paragraphs,
        )
        # The browser decides update vs new (it knows which diaries the password opens)
        entry_id = _clean_entry_id(payload.get("entry_id")) or f"{entry_date}_{uuid.uuid4().hex[:8]}"

        emb_res = await client.create_embeddings(paragraphs, input_type="passage")
        image_prompt = await _build_diary_image_prompt(
            client=client,
            entry_date=entry_date,
            weather=weather,
            title=title,
            content=content,
        )
        img_res = await client.generate_image(
            prompt=image_prompt,
            size=_diary_image_size(client, payload),
            metadata={
                "title": title,
                "location_info": weather,
                "time_info": entry_date,
                "excerpt": content[:90],
            },
        )

        now_iso = datetime.now(timezone.utc).isoformat()
        created_at = str(payload.get("created_at") or "").strip() or now_iso
        diary_payload = {
            "entry_id": entry_id,
            "user_id": user_id,
            "entry_date": entry_date,
            "weather": weather,
            "title": title,
            "content": content,
            "paragraphs": paragraphs,
            "image_url": img_res["image_url"],
            "image_prompt": img_res.get("image_prompt") or image_prompt,
            "image_model": img_res.get("image_model") or client.image_model,
            "image_provider": img_res.get("provider") or client.image_provider,
            "image_fallback_notice": img_res.get("fallback_notice"),
            "created_at": created_at,
            "updated_at": now_iso,
        }
        return {
            "action": "prepare_diary",
            "diary_payload": diary_payload,
            "embeddings_payload": _embeddings_payload(
                entry_id=entry_id,
                user_id=user_id,
                entry_date=entry_date,
                weather=weather,
                paragraphs=paragraphs,
                emb_res=emb_res,
                now_iso=now_iso,
            ),
            **_model_info_dict(client),
        }

    if action == "seed_test_diaries":
        now_iso = datetime.now(timezone.utc).isoformat()
        items: list[dict[str, Any]] = []
        for seed_item in SEED_TEST_DIARIES:
            entry_id = f"{seed_item['slug']}_u{user_id}"
            entry_date = seed_item["entry_date"]
            weather = seed_item["weather"]
            title = seed_item["title"]
            content = seed_item["content"]
            paragraphs = split_diary_paragraphs(content)
            emb_res = await client.create_embeddings(paragraphs, input_type="passage")
            image_url = _build_storyboard_svg_data_uri(
                prompt=f"{title} {weather} {content[:120]}",
                provider=client.image_provider,
                image_model=client.image_model,
                metadata={
                    "title": title,
                    "location_info": weather,
                    "time_info": entry_date,
                    "excerpt": paragraphs[0][:80] if paragraphs else title,
                },
            )
            items.append(
                {
                    "diary_payload": {
                        "entry_id": entry_id,
                        "user_id": user_id,
                        "entry_date": entry_date,
                        "weather": weather,
                        "title": title,
                        "content": content,
                        "paragraphs": paragraphs,
                        "image_url": image_url,
                        "image_prompt": (
                            f"Warm watercolor picture diary illustration for '{title}', "
                            f"date {entry_date}, weather {weather}"
                        ),
                        "image_model": client.image_model,
                        "image_provider": client.image_provider,
                        "image_fallback_notice": None,
                        "created_at": now_iso,
                        "updated_at": now_iso,
                    },
                    "embeddings_payload": _embeddings_payload(
                        entry_id=entry_id,
                        user_id=user_id,
                        entry_date=entry_date,
                        weather=weather,
                        paragraphs=paragraphs,
                        emb_res=emb_res,
                        now_iso=now_iso,
                    ),
                }
            )
        return {
            "action": "seed_test_diaries",
            "items": items,
            "created_count": len(items),
            "seeded_titles": [it["diary_payload"]["title"] for it in items],
            **_model_info_dict(client),
        }

    raise _bad_request(f"지원하지 않는 action입니다: {action}")


def _clean_entry_id(raw: Any) -> str:
    """Entry ids become file names in the visitor's folder: keep them to safe characters."""
    value = str(raw or "").strip()
    return value if _ENTRY_ID_RE.match(value) else ""
