from sqlalchemy.orm import Session

from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.models.service import AIService
from app.models.user import User

DEFAULT_SERVICES = [
    {
        "slug": "app-01",
        "name": "AI Service 01",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 01)",
        "icon_key": "Layers",
        "badge_color": "blue",
        "route_path": "/apps/app-01",
        "is_active": True,
        "default_order": 1,
    },
    {
        "slug": "app-02",
        "name": "AI Service 02",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 02)",
        "icon_key": "Bot",
        "badge_color": "indigo",
        "route_path": "/apps/app-02",
        "is_active": True,
        "default_order": 2,
    },
    {
        "slug": "app-03",
        "name": "AI Service 03",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 03)",
        "icon_key": "FileText",
        "badge_color": "violet",
        "route_path": "/apps/app-03",
        "is_active": True,
        "default_order": 3,
    },
    {
        "slug": "app-04",
        "name": "AI Service 04",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 04)",
        "icon_key": "Code",
        "badge_color": "cyan",
        "route_path": "/apps/app-04",
        "is_active": True,
        "default_order": 4,
    },
    {
        "slug": "app-05",
        "name": "AI Service 05",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 05)",
        "icon_key": "Sparkles",
        "badge_color": "emerald",
        "route_path": "/apps/app-05",
        "is_active": True,
        "default_order": 5,
    },
    {
        "slug": "app-06",
        "name": "AI Service 06",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 06)",
        "icon_key": "Languages",
        "badge_color": "amber",
        "route_path": "/apps/app-06",
        "is_active": True,
        "default_order": 6,
    },
    {
        "slug": "app-07",
        "name": "AI Service 07",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 07)",
        "icon_key": "Image",
        "badge_color": "rose",
        "route_path": "/apps/app-07",
        "is_active": True,
        "default_order": 7,
    },
    {
        "slug": "app-08",
        "name": "AI Service 08",
        "description": "추후 AI 서비스 연결 예정 (아이콘 슬롯 08)",
        "icon_key": "BarChart",
        "badge_color": "teal",
        "route_path": "/apps/app-08",
        "is_active": True,
        "default_order": 8,
    },
]


def seed_initial_data(db: Session) -> None:
    settings = get_settings()

    admin_username = settings.ADMIN_USERNAME.strip()
    admin_email = settings.ADMIN_EMAIL.strip().lower()
    admin = db.query(User).filter(User.username == admin_username).first()

    if admin is None:
        admin = User(
            username=admin_username,
            name=settings.ADMIN_NAME.strip(),
            email=admin_email,
            password_hash=hash_password(settings.ADMIN_PASSWORD),
            role="ADMIN",
        )
        db.add(admin)
    else:
        changed = False
        if admin.role != "ADMIN":
            admin.role = "ADMIN"
            changed = True
        if not verify_password(settings.ADMIN_PASSWORD, admin.password_hash):
            admin.password_hash = hash_password(settings.ADMIN_PASSWORD)
            changed = True
        if admin.email != admin_email:
            admin.email = admin_email
            changed = True
        if admin.name != settings.ADMIN_NAME.strip():
            admin.name = settings.ADMIN_NAME.strip()
            changed = True
        if changed:
            db.add(admin)

    for svc_data in DEFAULT_SERVICES:
        existing = db.query(AIService).filter(AIService.slug == svc_data["slug"]).first()
        if existing is None:
            db.add(AIService(**svc_data))

    db.commit()
