from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.core.security import get_current_user
from app.db.database import get_db
from app.models.announcement import Announcement
from app.models.user import User
from app.schemas.admin import AnnouncementResponse

router = APIRouter(prefix="/api/announcements", tags=["Announcements"])


@router.get("/active", response_model=list[AnnouncementResponse])
def list_active_announcements(
    _: User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    return (
        db.query(Announcement)
        .filter(Announcement.is_active.is_(True))
        .order_by(Announcement.created_at.desc(), Announcement.id.desc())
        .all()
    )
