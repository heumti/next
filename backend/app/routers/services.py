from fastapi import APIRouter, Depends, HTTPException, status
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.db.seed import format_service_display_name, get_service_categories
from app.models.service import AIService
from app.models.user import User
from app.schemas.service import AIServiceItem, DashboardResponse
from app.services.recommendation import get_dashboard_data

router = APIRouter(prefix="/api/services", tags=["Services"])


@router.get("/dashboard", response_model=DashboardResponse)
def get_dashboard(
    current_user: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return get_dashboard_data(db, current_user.id)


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
