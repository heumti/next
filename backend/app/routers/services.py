import os
from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.config import ENV_FILE, get_settings
from app.core.security import get_current_user
from app.core.service_model_specs import build_active_ai_config
from app.db.database import get_db
from app.db.seed import format_service_display_name, get_service_categories
from app.models.service import AIService
from app.models.user import User
from app.schemas.service import AIServiceItem, DashboardResponse
from app.services.recommendation import get_dashboard_data

router = APIRouter(prefix="/api/services", tags=["Services"])


def _read_env_value(key: str) -> str:
    val = (os.getenv(key) or "").strip()
    if val:
        return val
    try:
        if ENV_FILE.exists():
            for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
                stripped = line.strip()
                if not stripped or stripped.startswith("#") or "=" not in stripped:
                    continue
                k, v = stripped.split("=", 1)
                if k.strip() == key:
                    return v.strip().strip('"').strip("'")
    except Exception:
        pass
    return ""


@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_dashboard_data(db, current_user.id)


@router.get("/readiness")
def get_services_readiness(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """Return missing API key / configuration warnings per active service for the current user."""
    settings = get_settings()
    active_services = (
        db.query(AIService)
        .filter(AIService.is_active.is_(True))
        .order_by(AIService.default_order.asc())
        .all()
    )

    ext_mock = _read_env_value("EXTERNAL_DATA_MOCK_MODE").lower() == "true"
    dart_key = _read_env_value("DART_API_KEY")
    data_go_key = _read_env_value("DATA_GO_KR_API_KEY")
    kakao_key = (settings.KAKAO_REST_API_KEY or "").strip() or _read_env_value("KAKAO_REST_API_KEY")
    public_data_key = _read_env_value("PUBLIC_DATA_API_KEY")

    readiness: dict[str, list[dict[str, str]]] = {}

    for svc in active_services:
        slug = svc.slug
        issues: list[dict[str, str]] = []

        # 1) Active AI provider API key / base URL check (skipped in OPENAI_MOCK_MODE or non-AI services)
        if not settings.OPENAI_MOCK_MODE and slug not in ("next-pickit", "next-greenways", "next-careermate", "next-buddytrip"):
            active_cfg = build_active_ai_config(db, current_user.id, service_key=slug)
            provider = active_cfg.provider
            if provider == "openai" and not settings.is_key_configured(settings.OPENAI_API_KEY):
                issues.append(
                    {
                        "code": "missing_openai_key",
                        "title": "OPENAI_API_KEY가 설정되지 않았습니다",
                        "detail": "backend/.env 파일에 유효한 OPENAI_API_KEY를 등록하거나 상단 [Model 설정]에서 다른 공급자를 선택해 주세요.",
                        "action_hint": "model_settings",
                    }
                )
            elif provider == "nvidia" and not settings.is_key_configured(settings.NVIDIA_API_KEY):
                issues.append(
                    {
                        "code": "missing_nvidia_key",
                        "title": "NVIDIA_API_KEY가 설정되지 않았습니다",
                        "detail": "현재 공급자가 NVIDIA로 설정되어 있으나 backend/.env에 NVIDIA_API_KEY가 없습니다. 키를 등록하거나 상단 [Model 설정]에서 공급자를 변경해 주세요.",
                        "action_hint": "model_settings",
                    }
                )
            elif provider == "custom" and not (
                (active_cfg.custom_base_url or settings.CUSTOM_AI_BASE_URL or "").strip()
            ):
                issues.append(
                    {
                        "code": "missing_custom_base_url",
                        "title": "사용자 설정 API 서버 주소(CUSTOM_AI_BASE_URL)가 비어 있습니다",
                        "detail": "상단 [Model 설정] 또는 backend/.env에서 커스텀 서버 URL을 입력해 주세요.",
                        "action_hint": "model_settings",
                    }
                )

            # Image generation/docent apps (app-01, app-02, app-09) automatically use Custom model API when provider is NVIDIA
            if slug in ("app-01", "app-02", "app-09") and provider == "nvidia":
                if not settings.is_key_configured(settings.CUSTOM_AI_API_KEY):
                    issues.append(
                        {
                            "code": "missing_custom_api_key",
                            "title": "CUSTOM_AI_API_KEY가 설정되지 않았습니다",
                            "detail": "현재 공급자가 NVIDIA로 설정되어 있어 그림 생성·해설 시 Custom 모델 API를 사용합니다. backend/.env에 CUSTOM_AI_API_KEY를 등록하거나 상단 [Model 설정]에서 공급자를 변경해 주세요.",
                            "action_hint": "model_settings",
                        }
                    )
                if not (settings.CUSTOM_AI_BASE_URL or "").strip():
                    issues.append(
                        {
                            "code": "missing_custom_base_url",
                            "title": "사용자 설정 API 서버 주소(CUSTOM_AI_BASE_URL)가 비어 있습니다",
                            "detail": "현재 공급자가 NVIDIA로 설정되어 있어 그림 생성·해설 시 Custom 모델 API를 사용합니다. backend/.env에 CUSTOM_AI_BASE_URL을 입력해 주세요.",
                            "action_hint": "model_settings",
                        }
                    )

        # 2) Service-specific external API keys
        if slug == "app-03" and not ext_mock:
            missing_stock_keys: list[str] = []
            if not dart_key:
                missing_stock_keys.append("DART_API_KEY")
            if not data_go_key:
                missing_stock_keys.append("DATA_GO_KR_API_KEY")
            if missing_stock_keys:
                issues.append(
                    {
                        "code": "missing_stock_external_keys",
                        "title": f"주식 외부 공시·시세 API Key 누락 ({', '.join(missing_stock_keys)})",
                        "detail": (
                            f"backend/.env에 {', '.join(missing_stock_keys)}를 등록해야 실제 DART 공시 및 거래소 시세 대조·판단 훈련 신규 사례 생성이 정상 동작합니다."
                        ),
                        "action_hint": "env_config",
                    }
                )

        if slug == "app-05" and not settings.OPENAI_MOCK_MODE and not kakao_key:
            issues.append(
                {
                    "code": "missing_kakao_key",
                    "title": "KAKAO_REST_API_KEY가 설정되지 않았습니다",
                    "detail": "backend/.env에 KAKAO_REST_API_KEY를 등록하고 카카오 디벨로퍼스에서 [카카오맵]을 활성화하면 예약 매장 전화번호·주소가 자동 조회됩니다.",
                    "action_hint": "env_config",
                }
            )

        if slug == "next-greenways" and not public_data_key:
            issues.append(
                {
                    "code": "missing_greenways_key",
                    "title": "PUBLIC_DATA_API_KEY가 설정되지 않았습니다 (선택)",
                    "detail": "backend/.env에 공공데이터포털 인증키(PUBLIC_DATA_API_KEY)를 등록하면 실제 코리아둘레길·관광사진·기상청 날씨를 조회할 수 있습니다. 미설정 상태에서는 예시 둘레길 5개와 전국 자전거길(CSV)만 표시됩니다.",
                    "action_hint": "env_config",
                }
            )

        if slug == "next-buddytrip" and not public_data_key:
            issues.append(
                {
                    "code": "missing_buddytrip_key",
                    "title": "PUBLIC_DATA_API_KEY가 설정되지 않았습니다 (선택)",
                    "detail": "backend/.env에 공공데이터포털 인증키(PUBLIC_DATA_API_KEY)를 등록하면 실제 반려동물 동반 여행지·날씨를 조회할 수 있습니다. 미설정 상태에서는 예시 장소 8곳으로 동작합니다.",
                    "action_hint": "env_config",
                }
            )

        if slug == "app-19":
            from app.ai_modules.ssh_terminal.session_mgr import is_paramiko_available

            if not is_paramiko_available():
                issues.append(
                    {
                        "code": "missing_paramiko",
                        "title": "SSH 접속 라이브러리(paramiko)가 설치되지 않았습니다",
                        "detail": "백엔드 가상환경에 `pip install paramiko`를 설치하고 서버를 재시작해야 실시간 SSH 터미널 접속이 동작합니다.",
                        "action_hint": "env_config",
                    }
                )

        if issues:
            readiness[slug] = issues

    return {
        "mock_mode": bool(settings.OPENAI_MOCK_MODE),
        "services": readiness,
    }


@router.get("/health-check")
def get_services_dependency_health(
    force: bool = False,
    _: User = Depends(get_current_user),
):
    """Live connectivity check for DB & non-AI external APIs (cached 60s)."""
    from app.services.dependency_health import run_dependency_health_checks

    return run_dependency_health_checks(force=force)


@router.get("/{slug}", response_model=AIServiceItem)
def get_service_by_slug(
    slug: str,
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    service = (
        db.query(AIService)
        .filter(AIService.slug == slug, AIService.is_active.is_(True))
        .first()
    )
    if service is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="AI 서비스를 찾을 수 없습니다.",
        )
    return AIServiceItem.model_validate(service).model_copy(
        update={
            "name": format_service_display_name(service.slug, service.name),
            "categories": get_service_categories(service.slug),
        }
    )
