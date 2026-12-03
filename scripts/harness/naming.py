"""서비스 명명 규칙 (하네스 공통). 스캐폴드 스크립트, hook, 경계 검사 테스트가 함께 사용합니다.

slug      : kebab-case            예) doc-summary   (URL, DB ai_services.slug, e2e 스펙 파일명)
pkg       : snake_case            예) doc_summary   (backend/app/ai_modules/{pkg}/, 테이블 접두사 app_{pkg}_)
app_name  : PascalCase + "App"    예) DocSummaryApp (frontend/src/ai_apps/{app_name}/)
"""

import re
from pathlib import Path

SLUG_RE = re.compile(r"^[a-z][a-z0-9]*(-[a-z0-9]+)*$")
RESERVED_PREFIXES = ("app-", "fx-")  # placeholder 슬롯과 테스트 fixture 전용
REPO_ROOT = Path(__file__).resolve().parents[2]


def validate_slug(slug: str) -> None:
    if not SLUG_RE.match(slug):
        raise ValueError(f"slug '{slug}'는 kebab-case(소문자/숫자/하이픈)여야 합니다.")
    if slug.startswith(RESERVED_PREFIXES):
        raise ValueError(f"slug '{slug}'는 예약 접두사 {RESERVED_PREFIXES}를 쓸 수 없습니다.")


def pkg_name(slug: str) -> str:
    return slug.replace("-", "_")


def app_name(slug: str) -> str:
    return "".join(part.capitalize() for part in slug.split("-")) + "App"


def table_prefix(slug: str) -> str:
    return f"app_{pkg_name(slug)}_"


def service_paths(slug: str) -> dict[str, str]:
    """서비스 1개가 소유하는 경로 (repo 루트 기준, POSIX 표기)."""
    pkg = pkg_name(slug)
    return {
        "backend_pkg": f"backend/app/ai_modules/{pkg}/",
        "backend_test": f"backend/tests/apps/test_{pkg}.py",
        "frontend_app": f"frontend/src/ai_apps/{app_name(slug)}/",
        "e2e_spec": f"e2e/tests/apps/{slug}.spec.ts",
        "spec_doc": f"docs/services/{slug}.md",
    }


# 서비스 브랜치에서 수정이 허용되는 공유 "등록 지점" (서비스당 1줄 추가만)
REGISTRATION_POINTS = (
    "backend/app/ai_modules/registry.py",
    "frontend/src/ai_apps/registry.js",
)

# 서비스 브랜치에서 수정 시 사용자 확인이 필요한 공유 파일 (전 서비스에 영향)
SHARED_ASK_FILES = (
    "frontend/src/components/ServiceIconCard.jsx",
    "backend/app/core/config.py",
    "backend/.env-example",
    "backend/requirements.txt",
    "frontend/package.json",
    "frontend/package-lock.json",
)
