"""팀 포털 라우터용 입구: run_team(payload, user_id).

팀 라우터는 핸들러를 handler(payload: dict, user_id: int)로 부르고, 입력 검사·컨텍스트를 넘겨주지 않습니다.
그래서 이 입구가 그 일을 맡은 뒤 개발 환경과 같은 run(req, ctx)를 부릅니다. 서비스 본체는 바뀌지 않습니다.

  입력 검사(422) → ctx 만들기 → run(req, ctx) → 실패 시 가린 로그·내용 없는 502

포털 DB는 쓰지 않습니다(생년월일도 저장하지 않음). 그래서 포털 DB 세션을 열지 않습니다.
타로 '하루 한 번' 기록만 서비스 전용 DB 파일(db.py, service_dbs/daily_pause.db)에 둡니다.
"""

import logging
import traceback
from types import SimpleNamespace
from typing import Any

from fastapi import HTTPException
from fastapi.encoders import jsonable_encoder
from pydantic import ValidationError

from app.core.openai_client import get_openai_client

from ._compat import ServiceContext, load_settings, redact
from .handler import run
from .schema import DailyPauseRequest

TEAM_SLUG = "app-06"  # 팀 포털은 서비스 주소를 자리 번호로 고정해 씁니다

logger = logging.getLogger(__name__)


async def run_team(payload: dict[str, Any], user_id: int) -> Any:
    # 1) 입력 검사: 형식이 틀리면 이 요청만 422로 돌려보냅니다 (팀 라우터는 HTTPException을 그대로 전달).
    try:
        req = DailyPauseRequest.model_validate(payload or {})
    except ValidationError as exc:
        raise HTTPException(status_code=422, detail=exc.errors(include_url=False, include_context=False)) from None

    settings = load_settings()
    ctx = ServiceContext(
        slug=TEAM_SLUG, db=None, user=SimpleNamespace(id=user_id), settings=settings, openai=get_openai_client()
    )
    try:
        return jsonable_encoder(await run(req, ctx))
    except HTTPException:
        raise
    except Exception as exc:
        logger.error("daily-pause 실행 오류\n%s", redact("".join(traceback.format_exception(exc)), settings))
        # 팀 라우터는 일반 예외의 내용(str(exc))을 응답에 담으므로, 여기서 내용 없는 502로 바꿔 던집니다.
        raise HTTPException(
            status_code=502, detail="오늘의 쉼표 실행 중 오류가 발생했습니다. 잠시 뒤 다시 시도해 주세요."
        ) from None
