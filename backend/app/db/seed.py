from sqlalchemy.orm import Session

from app.ai_modules.registry import SERVICE_MODULES
from app.core.config import get_settings
from app.core.security import hash_password, verify_password
from app.models.service import AIService
from app.models.user import User

PLACEHOLDER_SLOT_COUNT = 8
_PLACEHOLDER_STYLES = [
    ("Layers", "blue"),
    ("Bot", "indigo"),
    ("FileText", "violet"),
    ("Code", "cyan"),
    ("Sparkles", "emerald"),
    ("Languages", "amber"),
    ("Image", "rose"),
    ("BarChart", "teal"),
]

# 테스트 전용 fixture 서비스: 실제 서비스 슬롯 전환과 무관하게 코어 회귀 테스트가 항상
# 같은 placeholder 동작을 가진 서비스를 사용할 수 있도록 합니다.
FIXTURE_SLOT_COUNT = 8
FIXTURE_ORDER_BASE = 1000


def placeholder_slug(slot: int) -> str:
    return f"app-{slot:02d}"


def _placeholder_entry(slot: int) -> dict:
    icon_key, badge_color = _PLACEHOLDER_STYLES[(slot - 1) % len(_PLACEHOLDER_STYLES)]
    slug = placeholder_slug(slot)
    return {
        "slug": slug,
        "name": f"AI Service {slot:02d}",
        "description": f"추후 AI 서비스 연결 예정 (아이콘 슬롯 {slot:02d})",
        "icon_key": icon_key,
        "badge_color": badge_color,
        "route_path": f"/apps/{slug}",
        "is_active": True,
        "default_order": slot,
    }


def _fixture_entry(n: int) -> dict:
    icon_key, badge_color = _PLACEHOLDER_STYLES[(n - 1) % len(_PLACEHOLDER_STYLES)]
    slug = f"fx-{n:02d}"
    return {
        "slug": slug,
        "name": f"Fixture Service {n:02d}",
        "description": f"테스트 전용 fixture 서비스 {n:02d}",
        "icon_key": icon_key,
        "badge_color": badge_color,
        "route_path": f"/apps/{slug}",
        "is_active": True,
        "default_order": FIXTURE_ORDER_BASE + n,
    }


def build_service_catalog(include_fixtures: bool = False) -> list[dict]:
    """placeholder 슬롯 위에 등록된 서비스 모듈을 덮어써서 최종 카탈로그를 만듭니다."""
    by_slot: dict[int, dict] = {
        slot: _placeholder_entry(slot) for slot in range(1, PLACEHOLDER_SLOT_COUNT + 1)
    }
    for module in SERVICE_MODULES:
        by_slot[module.slot] = module.catalog_entry()

    catalog = [by_slot[slot] for slot in sorted(by_slot)]
    if include_fixtures:
        catalog.extend(_fixture_entry(n) for n in range(1, FIXTURE_SLOT_COUNT + 1))
    return catalog


def _sync_services(db: Session, catalog: list[dict]) -> None:
    """카탈로그 기준으로 ai_services를 맞춥니다.

    - slug가 같은 행이 있으면 갱신합니다.
    - 없으면 같은 슬롯(default_order)을 쓰던, 카탈로그에 없는 행을 이어받습니다.
      (placeholder → 서비스 전환, 서비스 등록 해제 → placeholder 복귀, slug 변경 시 같은 id와 이용 통계 유지)
    - 카탈로그에 없는 나머지 행은 삭제하지 않고 비활성화합니다.
    """
    catalog_slugs = {e["slug"] for e in catalog}
    for entry in catalog:
        row = db.query(AIService).filter(AIService.slug == entry["slug"]).first()
        if row is None:
            row = (
                db.query(AIService)
                .filter(
                    AIService.default_order == entry["default_order"],
                    AIService.slug.notin_(catalog_slugs),
                )
                .first()
            )

        if row is None:
            db.add(AIService(**entry))
            db.flush()
            continue

        for key, value in entry.items():
            if getattr(row, key) != value:
                setattr(row, key, value)
        db.flush()

    for orphan in db.query(AIService).filter(AIService.slug.notin_(catalog_slugs)).all():
        if orphan.is_active:
            orphan.is_active = False


def _sync_admin(db: Session) -> None:
    settings = get_settings()

    admin_username = settings.ADMIN_USERNAME.strip()
    admin_email = settings.ADMIN_EMAIL.strip().lower()
    admin = db.query(User).filter(User.username == admin_username).first()

    if admin is None:
        db.add(
            User(
                username=admin_username,
                name=settings.ADMIN_NAME.strip(),
                email=admin_email,
                password_hash=hash_password(settings.ADMIN_PASSWORD),
                role="ADMIN",
            )
        )
        return

    if admin.role != "ADMIN":
        admin.role = "ADMIN"
    if not verify_password(settings.ADMIN_PASSWORD, admin.password_hash):
        admin.password_hash = hash_password(settings.ADMIN_PASSWORD)
    if admin.email != admin_email:
        admin.email = admin_email
    if admin.name != settings.ADMIN_NAME.strip():
        admin.name = settings.ADMIN_NAME.strip()


def seed_initial_data(db: Session) -> None:
    settings = get_settings()
    _sync_admin(db)
    _sync_services(
        db, build_service_catalog(include_fixtures=settings.ENABLE_TEST_FIXTURE_SERVICES)
    )
    db.commit()
