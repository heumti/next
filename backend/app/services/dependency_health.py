"""Lightweight live connectivity checks for non-AI external dependencies & DB.

Checks run concurrently with short timeouts and are cached in-memory for 60 seconds
so login calls stay fast without hitting rate limits.
AI Model APIs (OpenAI / NVIDIA / Custom) are intentionally excluded.
"""

from concurrent.futures import ThreadPoolExecutor
from datetime import datetime, timedelta, timezone
import os
import threading
import time
from typing import Any

import httpx
from sqlalchemy import text

from app.core.config import get_settings
from app.db.database import engine

_CACHE_TTL_SECONDS = 60.0
_CACHE_LOCK = threading.Lock()
_CACHE_VALUE: dict[str, Any] | None = None
_CACHE_TS: float = 0.0
_PROBE_TIMEOUT = 3.0


def _read_env(name: str) -> str:
    return (os.getenv(name) or "").strip()


def _is_truthy(value: str) -> bool:
    return value.strip().lower() in ("1", "true", "yes", "on")


def _check_database() -> dict[str, Any]:
    dialect = engine.dialect.name
    label = "Neon PostgreSQL" if dialect == "postgresql" else f"SQLite ({dialect})"
    try:
        with engine.connect() as conn:
            conn.execute(text("SELECT 1"))
        return {
            "id": "database",
            "name": f"메인 DB ({label})",
            "affected_services": [],
            "status": "ok",
            "message": "정상 연결됨",
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "id": "database",
            "name": f"메인 DB ({label})",
            "affected_services": [],
            "status": "error",
            "message": f"DB 접속 실패: {type(exc).__name__}",
        }


def _parse_data_go_kr_response(resp: httpx.Response) -> tuple[bool, str]:
    body_text = (resp.text or "").strip()
    if resp.status_code != 200:
        return False, f"HTTP {resp.status_code} 오류"
    try:
        data = resp.json()
        header = (data.get("response") or {}).get("header") or {}
        code = str(header.get("resultCode") or "")
        msg = str(header.get("resultMsg") or "")
        if code in ("00", "0000", ""):
            return True, "정상 응답"
        return False, f"응답 코드 {code}: {msg or '오류'}"
    except Exception:
        # data.go.kr often returns XML with errMsg/returnAuthMsg on key/authorization failure
        upper = body_text.upper()
        for err_code, label in (
            ("SERVICE_KEY_IS_NOT_REGISTERED_ERROR", "미등록 인증키"),
            ("SERVICE_ACCESS_DENIED_ERROR", "해당 데이터 활용 신청 미승인"),
            ("LIMITED_NUMBER_OF_SERVICE_REQUESTS_EXCEEDS_ERROR", "일일 호출 한도 초과"),
            ("DEADLINE_HAS_EXPIRED_ERROR", "인증키 만료"),
        ):
            if err_code in upper:
                return False, label
        return False, "비정상 응답 형식 (JSON 파싱 실패)"


def _probe_data_go_kr(
    *,
    check_id: str,
    name: str,
    affected_services: list[str],
    url: str,
    params: dict[str, Any],
    api_key: str,
    mock_mode: bool,
) -> dict[str, Any]:
    if mock_mode:
        return {
            "id": check_id,
            "name": name,
            "affected_services": affected_services,
            "status": "skipped",
            "message": "Mock 모드에서는 외부 점검을 건너뜁니다.",
        }
    if not api_key:
        return {
            "id": check_id,
            "name": name,
            "affected_services": affected_services,
            "status": "skipped",
            "message": "API Key 미설정",
        }
    try:
        resp = httpx.get(url, params={**params, "serviceKey": api_key}, timeout=_PROBE_TIMEOUT)
        ok, msg = _parse_data_go_kr_response(resp)
        return {
            "id": check_id,
            "name": name,
            "affected_services": affected_services,
            "status": "ok" if ok else "error",
            "message": msg,
        }
    except Exception as exc:  # noqa: BLE001
        return {
            "id": check_id,
            "name": name,
            "affected_services": affected_services,
            "status": "error",
            "message": f"연결 실패 ({type(exc).__name__})",
        }


def _probe_kakao_local(api_key: str, mock_mode: bool) -> dict[str, Any]:
    base = {
        "id": "kakao_local",
        "name": "카카오 로컬 API",
        "affected_services": ["app-05"],
    }
    if mock_mode:
        return {**base, "status": "skipped", "message": "Mock 모드에서는 외부 점검을 건너뜁니다."}
    if not api_key:
        return {**base, "status": "skipped", "message": "KAKAO_REST_API_KEY 미설정"}
    try:
        resp = httpx.get(
            "https://dapi.kakao.com/v2/local/search/keyword.json",
            params={"query": "수원역", "size": 1},
            headers={"Authorization": f"KakaoAK {api_key}"},
            timeout=_PROBE_TIMEOUT,
        )
        if resp.status_code == 200:
            return {**base, "status": "ok", "message": "정상 응답"}
        detail = f"HTTP {resp.status_code}"
        try:
            err = resp.json()
            msg = err.get("message") or err.get("msg") or ""
            if msg:
                detail = f"{detail}: {msg}"
        except Exception:
            pass
        return {**base, "status": "error", "message": detail}
    except Exception as exc:  # noqa: BLE001
        return {**base, "status": "error", "message": f"연결 실패 ({type(exc).__name__})"}


def _probe_dart(api_key: str, mock_mode: bool) -> dict[str, Any]:
    base = {
        "id": "dart_api",
        "name": "금융감독원 OpenDART",
        "affected_services": ["app-03"],
    }
    if mock_mode:
        return {**base, "status": "skipped", "message": "Mock 모드에서는 외부 점검을 건너뜁니다."}
    if not api_key:
        return {**base, "status": "skipped", "message": "DART_API_KEY 미설정"}
    try:
        resp = httpx.get(
            "https://opendart.fss.or.kr/api/company.json",
            params={"crtfc_key": api_key, "corp_code": "00126380"},
            timeout=_PROBE_TIMEOUT,
        )
        if resp.status_code != 200:
            return {**base, "status": "error", "message": f"HTTP {resp.status_code} 오류"}
        data = resp.json()
        status_code = str(data.get("status") or "")
        if status_code == "000":
            return {**base, "status": "ok", "message": "정상 응답"}
        return {
            **base,
            "status": "error",
            "message": f"응답 코드 {status_code}: {data.get('message') or '인증/조회 오류'}",
        }
    except Exception as exc:  # noqa: BLE001
        return {**base, "status": "error", "message": f"연결 실패 ({type(exc).__name__})"}


def _probe_openai_model(
    *,
    check_id: str,
    name: str,
    affected_services: list[str],
    api_key: str,
    model_id: str,
    mock_mode: bool,
) -> dict[str, Any]:
    base = {
        "id": check_id,
        "name": name,
        "affected_services": affected_services,
    }
    if mock_mode:
        return {**base, "status": "skipped", "message": "Mock 모드에서는 외부 점검을 건너뜁니다."}
    if not api_key:
        return {**base, "status": "skipped", "message": "OPENAI_API_KEY 미설정"}
    if not model_id:
        return {**base, "status": "skipped", "message": "모델명 미설정"}
    try:
        resp = httpx.get(
            f"https://api.openai.com/v1/models/{model_id}",
            headers={"Authorization": f"Bearer {api_key}"},
            timeout=_PROBE_TIMEOUT,
        )
        if resp.status_code == 200:
            return {**base, "status": "ok", "message": f"{model_id} 사용 가능"}
        if resp.status_code == 401:
            return {**base, "status": "error", "message": "OPENAI_API_KEY 인증 실패 (401)"}
        if resp.status_code == 404:
            return {**base, "status": "error", "message": f"모델 미존재/권한 없음 ({model_id})"}
        return {**base, "status": "error", "message": f"HTTP {resp.status_code} 오류"}
    except Exception as exc:  # noqa: BLE001
        return {**base, "status": "error", "message": f"연결 실패 ({type(exc).__name__})"}


def _probe_custom_models(
    *,
    base_url: str,
    api_key: str,
    image_model: str,
    vision_model: str,
    mock_mode: bool,
) -> list[dict[str, Any]]:
    img_base = {
        "id": "custom_image_model",
        "name": f"Custom 그림 생성 모델 ({image_model})",
        "affected_services": ["app-01", "app-09"],
    }
    vis_base = {
        "id": "custom_vision_model",
        "name": f"Custom 그림 해석 모델 ({vision_model})",
        "affected_services": ["app-02"],
    }
    if mock_mode:
        msg = "Mock 모드에서는 외부 점검을 건너뜁니다."
        return [{**img_base, "status": "skipped", "message": msg}, {**vis_base, "status": "skipped", "message": msg}]
    cleaned_base = (base_url or "").strip().rstrip("/")
    if not cleaned_base:
        msg = "CUSTOM_AI_BASE_URL 미설정"
        return [{**img_base, "status": "skipped", "message": msg}, {**vis_base, "status": "skipped", "message": msg}]
    if not api_key:
        msg = "CUSTOM_AI_API_KEY 미설정"
        return [{**img_base, "status": "skipped", "message": msg}, {**vis_base, "status": "skipped", "message": msg}]
    try:
        headers = {"Authorization": f"Bearer {api_key}"}
        resp = httpx.get(f"{cleaned_base}/models", headers=headers, timeout=_PROBE_TIMEOUT)
        if resp.status_code != 200:
            err = f"HTTP {resp.status_code} 오류"
            return [{**img_base, "status": "error", "message": err}, {**vis_base, "status": "error", "message": err}]
        data = resp.json()
        available = {
            str(m.get("id") or "").strip().lower()
            for m in (data.get("data") or [])
            if isinstance(m, dict) and m.get("id")
        }

        def _evaluate(meta: dict[str, Any], target_model: str) -> dict[str, Any]:
            target_low = (target_model or "").strip().lower()
            if not target_low:
                return {**meta, "status": "skipped", "message": "모델명 미설정"}
            if not available:
                # Server responded 200 OK but omitted model list
                return {**meta, "status": "ok", "message": "서버 응답 정상 (목록 미제공)"}
            if target_low in available or any(target_low in mid for mid in available):
                return {**meta, "status": "ok", "message": f"{target_model} 사용 가능"}
            return {**meta, "status": "error", "message": f"서버 목록에서 모델을 찾을 수 없음 ({target_model})"}

        return [_evaluate(img_base, image_model), _evaluate(vis_base, vision_model)]
    except Exception as exc:  # noqa: BLE001
        err = f"연결 실패 ({type(exc).__name__})"
        return [{**img_base, "status": "error", "message": err}, {**vis_base, "status": "error", "message": err}]


def _kst_today_yyyymmdd() -> str:
    kst = timezone(timedelta(hours=9))
    return datetime.now(kst).strftime("%Y%m%d")


def run_dependency_health_checks(force: bool = False) -> dict[str, Any]:
    """Run non-AI DB & external API health checks with a 60-second in-memory cache."""
    global _CACHE_VALUE, _CACHE_TS

    now = time.monotonic()
    with _CACHE_LOCK:
        if not force and _CACHE_VALUE is not None and (now - _CACHE_TS) < _CACHE_TTL_SECONDS:
            return _CACHE_VALUE

    settings = get_settings()
    ai_mock = bool(settings.OPENAI_MOCK_MODE)
    ext_mock = ai_mock or _is_truthy(_read_env("EXTERNAL_DATA_MOCK_MODE"))

    kakao_key = _read_env("KAKAO_REST_API_KEY")
    dart_key = _read_env("DART_API_KEY")
    data_go_key = _read_env("DATA_GO_KR_API_KEY")
    public_data_key = _read_env("PUBLIC_DATA_API_KEY")

    openai_key = _read_env("OPENAI_API_KEY") or (settings.OPENAI_API_KEY or "").strip()
    if not settings.is_key_configured(openai_key):
        openai_key = ""
    openai_image_model = _read_env("OPENAI_IMAGE_MODEL") or (settings.OPENAI_IMAGE_MODEL or "gpt-image-2.5-flare").strip()

    custom_base_url = _read_env("CUSTOM_AI_BASE_URL") or (settings.CUSTOM_AI_BASE_URL or "").strip()
    custom_key = _read_env("CUSTOM_AI_API_KEY") or (settings.CUSTOM_AI_API_KEY or "").strip()
    if not settings.is_key_configured(custom_key):
        custom_key = ""
    custom_image_model = _read_env("CUSTOM_AI_IMAGE_MODEL") or (settings.CUSTOM_AI_IMAGE_MODEL or "Qwen-Image").strip()
    custom_vision_model = _read_env("CUSTOM_AI_VISION_MODEL") or "qwen3-vl-32b"

    tasks = [
        lambda: [_check_database()],
        lambda: [_probe_kakao_local(kakao_key, ai_mock)],
        lambda: [_probe_dart(dart_key, ext_mock)],
        lambda: [
            _probe_openai_model(
                check_id="openai_image_model",
                name=f"OpenAI 그림 생성 모델 ({openai_image_model})",
                affected_services=["app-01", "app-09"],
                api_key=openai_key,
                model_id=openai_image_model,
                mock_mode=ai_mock,
            )
        ],
        lambda: _probe_custom_models(
            base_url=custom_base_url,
            api_key=custom_key,
            image_model=custom_image_model,
            vision_model=custom_vision_model,
            mock_mode=ai_mock,
        ),
        lambda: [
            _probe_data_go_kr(
                check_id="data_go_stock",
                name="공공데이터포털 (금융위 주식시세)",
                affected_services=["app-03"],
                url="https://apis.data.go.kr/1160100/service/GetStockSecuritiesInfoService/getStockPriceInfo",
                params={"numOfRows": 1, "pageNo": 1, "resultType": "json"},
                api_key=data_go_key,
                mock_mode=ext_mock,
            )
        ],
        lambda: [
            _probe_data_go_kr(
                check_id="public_durunubi",
                name="공공데이터포털 (두루누비 둘레길)",
                affected_services=["next-greenways"],
                url="https://apis.data.go.kr/B551011/Durunubi/courseList",
                params={"numOfRows": 1, "pageNo": 1, "MobileOS": "ETC", "MobileApp": "NEXT", "_type": "json"},
                api_key=public_data_key,
                mock_mode=ext_mock,
            )
        ],
        lambda: [
            _probe_data_go_kr(
                check_id="public_tour",
                name="공공데이터포털 (국문 관광정보 v2)",
                affected_services=["next-greenways"],
                url="https://apis.data.go.kr/B551011/KorService2/areaBasedList2",
                params={"numOfRows": 1, "pageNo": 1, "MobileOS": "ETC", "MobileApp": "NEXT", "_type": "json"},
                api_key=public_data_key,
                mock_mode=ext_mock,
            )
        ],
        lambda: [
            _probe_data_go_kr(
                check_id="public_gallery",
                name="공공데이터포털 (관광사진 갤러리)",
                affected_services=["next-greenways"],
                url="https://apis.data.go.kr/B551011/PhotoGalleryService1/galleryList1",
                params={"numOfRows": 1, "pageNo": 1, "MobileOS": "ETC", "MobileApp": "NEXT", "_type": "json"},
                api_key=public_data_key,
                mock_mode=ext_mock,
            )
        ],
        lambda: [
            _probe_data_go_kr(
                check_id="public_korpet",
                name="공공데이터포털 (반려동물 동반여행 v2)",
                affected_services=["next-buddytrip"],
                url="https://apis.data.go.kr/B551011/KorPetTourService2/areaBasedList2",
                params={"numOfRows": 1, "pageNo": 1, "MobileOS": "ETC", "MobileApp": "NEXT", "_type": "json"},
                api_key=public_data_key,
                mock_mode=ext_mock,
            )
        ],
        lambda: [
            _probe_data_go_kr(
                check_id="public_kma",
                name="공공데이터포털 (기상청 단기예보)",
                affected_services=["next-greenways", "next-buddytrip"],
                url="https://apis.data.go.kr/1360000/VilageFcstInfoService_2.0/getUltraSrtNcst",
                params={
                    "numOfRows": 1,
                    "pageNo": 1,
                    "dataType": "JSON",
                    "base_date": _kst_today_yyyymmdd(),
                    "base_time": "0600",
                    "nx": 60,
                    "ny": 121,
                },
                api_key=public_data_key,
                mock_mode=ext_mock,
            )
        ],
    ]

    with ThreadPoolExecutor(max_workers=len(tasks)) as pool:
        checks = [item for batch in pool.map(lambda fn: fn(), tasks) for item in batch]

    issues_by_service: dict[str, list[dict[str, str]]] = {}
    for item in checks:
        if item["status"] != "error":
            continue
        for slug in item["affected_services"]:
            issues_by_service.setdefault(slug, []).append(
                {
                    "code": f"health_{item['id']}",
                    "title": f"{item['name']} 접속 오류 ({item['message']})",
                    "detail": f"{item['name']} 실시간 응답 점검에 실패했습니다: {item['message']}",
                    "action_hint": "env_config",
                }
            )

    result = {
        "checked_at": datetime.now(timezone.utc).isoformat(),
        "mock_mode": ext_mock,
        "checks": checks,
        "issues_by_service": issues_by_service,
    }
    with _CACHE_LOCK:
        _CACHE_VALUE = result
        _CACHE_TS = time.monotonic()
    return result


def clear_dependency_health_cache() -> None:
    global _CACHE_VALUE, _CACHE_TS
    with _CACHE_LOCK:
        _CACHE_VALUE = None
        _CACHE_TS = 0.0
