"""하네스 경계 검사: 서비스 간 격리 규칙(DESIGN.md §7)을 기계적으로 검증합니다.

이 테스트가 실패하면 서비스 코드가 격리 규칙을 어긴 것입니다. 테스트를 완화하지 말고 코드를 고치세요.
"""

import ast
import re
import sys
from pathlib import Path

import pytest

REPO_ROOT = Path(__file__).resolve().parents[2]
sys.path.insert(0, str(REPO_ROOT / "scripts"))

from harness.naming import (  # noqa: E402
    RESERVED_PREFIXES,
    SLUG_RE,
    app_name,
    pkg_name,
    service_paths,
    table_prefix,
)
from app.ai_modules.registry import SERVICE_MODULES  # noqa: E402

BACKEND_APP = REPO_ROOT / "backend" / "app"
AI_MODULES = BACKEND_APP / "ai_modules"
FRONTEND_SRC = REPO_ROOT / "frontend" / "src"
AI_APPS = FRONTEND_SRC / "ai_apps"
E2E_APPS = REPO_ROOT / "e2e" / "tests" / "apps"

CORE_MODULE_FILES = {"__init__.py", "base.py", "registry.py"}


def _service_pkgs() -> list[Path]:
    return sorted(
        p for p in AI_MODULES.iterdir() if p.is_dir() and not p.name.startswith("__")
    )


def _frontend_app_dirs() -> list[Path]:
    return sorted(p for p in AI_APPS.iterdir() if p.is_dir())


def _imports(py_file: Path) -> list[tuple[str, int]]:
    """(모듈명, 상대 import level) 목록."""
    tree = ast.parse(py_file.read_text(encoding="utf-8"))
    found: list[tuple[str, int]] = []
    for node in ast.walk(tree):
        if isinstance(node, ast.Import):
            found.extend((alias.name, 0) for alias in node.names)
        elif isinstance(node, ast.ImportFrom):
            found.append((node.module or "", node.level))
    return found


# ---------------------------------------------------------------- registry


def test_registry_slugs_and_slots_are_unique_and_valid():
    slugs = [m.slug for m in SERVICE_MODULES]
    slots = [m.slot for m in SERVICE_MODULES]
    assert len(slugs) == len(set(slugs)), f"중복 slug: {slugs}"
    assert len(slots) == len(set(slots)), f"중복 slot: {slots}"
    for m in SERVICE_MODULES:
        assert SLUG_RE.match(m.slug), f"slug 형식 오류: {m.slug}"
        assert not m.slug.startswith(RESERVED_PREFIXES), f"예약 접두사 사용: {m.slug}"
        assert m.slot >= 1, f"slot은 1 이상이어야 합니다: {m.slug}"


def test_registered_modules_live_in_matching_package():
    for m in SERVICE_MODULES:
        expected = f"app.ai_modules.{pkg_name(m.slug)}"
        actual = m.handler.__module__
        assert actual == expected or actual.startswith(expected + "."), (
            f"{m.slug}의 핸들러는 {expected} 패키지 안에 있어야 합니다 (현재: {actual})"
        )


def test_registered_icons_and_colors_exist_in_frontend():
    card = (FRONTEND_SRC / "components" / "ServiceIconCard.jsx").read_text(encoding="utf-8")
    icon_block = re.search(r"ICON_MAP\s*=\s*\{(.*?)\}", card, re.S).group(1)
    color_block = re.search(r"COLOR_MAP\s*=\s*\{(.*?)\}", card, re.S).group(1)
    icons = set(re.findall(r"\b([A-Z]\w*)\b", icon_block))
    colors = set(re.findall(r"^\s*(\w+)\s*:", color_block, re.M))
    for m in SERVICE_MODULES:
        assert m.icon_key in icons, f"{m.slug}: icon_key '{m.icon_key}'가 ICON_MAP에 없습니다"
        assert m.badge_color in colors, f"{m.slug}: badge_color '{m.badge_color}'가 COLOR_MAP에 없습니다"


def test_every_registered_service_has_its_own_tests():
    for m in SERVICE_MODULES:
        paths = service_paths(m.slug)
        for key in ("backend_test", "e2e_spec"):
            assert (REPO_ROOT / paths[key]).is_file(), f"{m.slug}: {paths[key]} 단독 테스트가 없습니다"


# ---------------------------------------------------------------- backend isolation


@pytest.mark.parametrize("pkg_dir", _service_pkgs(), ids=lambda p: p.name)
def test_service_package_imports_only_core(pkg_dir: Path):
    forbidden_prefixes = ("app.routers", "app.services", "app.main", "app.db.seed")
    for py in pkg_dir.rglob("*.py"):
        for module, level in _imports(py):
            where = f"{py.relative_to(REPO_ROOT)}: '{module}'"
            if level > 0:
                depth = len(py.relative_to(pkg_dir).parts)  # 패키지 루트 파일이면 1
                assert level <= depth, f"{where} 상대 import가 서비스 패키지 밖을 가리킵니다"
                continue
            if module.startswith("app.ai_modules."):
                target = module.split(".")[2]
                assert target in (pkg_dir.name, "base"), f"{where} 다른 서비스 import 금지"
            assert not module.startswith(forbidden_prefixes), f"{where} 코어 라우터/서비스 계층 import 금지"


def test_core_does_not_import_service_packages():
    pkg_names = {p.name for p in _service_pkgs()}
    for py in BACKEND_APP.rglob("*.py"):
        rel = py.relative_to(AI_MODULES) if py.is_relative_to(AI_MODULES) else None
        if rel is not None and (rel.parts[0] in pkg_names or rel.name == "registry.py"):
            continue
        for module, _ in _imports(py):
            parts = module.split(".")
            if len(parts) >= 3 and parts[:2] == ["app", "ai_modules"]:
                assert parts[2] not in pkg_names, (
                    f"{py.relative_to(REPO_ROOT)}: 코어는 서비스 패키지({parts[2]})를 직접 import 할 수 없습니다 (registry.py만 허용)"
                )


def test_service_tables_use_namespaced_prefix():
    pattern = re.compile(r"__tablename__\s*=\s*['\"]([^'\"]+)['\"]")
    for pkg_dir in _service_pkgs():
        prefix = f"app_{pkg_dir.name}_"
        for py in pkg_dir.rglob("*.py"):
            for table in pattern.findall(py.read_text(encoding="utf-8")):
                assert table.startswith(prefix), f"{py.relative_to(REPO_ROOT)}: 테이블 '{table}'은 '{prefix}' 접두사가 필요합니다"
    for py in BACKEND_APP.joinpath("models").rglob("*.py"):
        for table in pattern.findall(py.read_text(encoding="utf-8")):
            assert not table.startswith("app_"), f"코어 테이블 '{table}'은 서비스 전용 접두사 app_ 를 쓸 수 없습니다"


def test_service_table_prefix_helper_matches_package():
    for m in SERVICE_MODULES:
        assert table_prefix(m.slug) == f"app_{pkg_name(m.slug)}_"


# ---------------------------------------------------------------- frontend isolation

IMPORT_RE = re.compile(
    r"""(?:import\s[^'"]*?from\s*|import\s*\(\s*|import\s+|require\s*\(\s*)['"]([^'"]+)['"]"""
)


@pytest.mark.parametrize("app_dir", _frontend_app_dirs(), ids=lambda p: p.name)
def test_frontend_app_imports_only_shared_modules(app_dir: Path):
    forbidden_dirs = [FRONTEND_SRC / "pages", FRONTEND_SRC / "context"]
    for f in app_dir.rglob("*"):
        if f.suffix not in {".js", ".jsx", ".ts", ".tsx"}:
            continue
        for spec in IMPORT_RE.findall(f.read_text(encoding="utf-8")):
            if not spec.startswith("."):
                continue
            target = (f.parent / spec).resolve()
            where = f"{f.relative_to(REPO_ROOT)}: '{spec}'"
            if target.is_relative_to(AI_APPS.resolve()):
                rel = target.relative_to(AI_APPS.resolve())
                assert rel.parts and rel.parts[0] == app_dir.name, f"{where} 다른 AI 앱 참조 금지"
            for d in forbidden_dirs:
                assert not target.is_relative_to(d.resolve()), f"{where} pages/context 참조 금지 (전역 상태 오염 방지)"


def test_frontend_registry_matches_backend_modules():
    registry = (AI_APPS / "registry.js").read_text(encoding="utf-8")
    entries = re.findall(r"['\"]([a-z0-9-]+)['\"]\s*:\s*lazy\(\s*\(\)\s*=>\s*import\(\s*['\"]\./([\w]+)['\"]", registry)
    backend_slugs = {m.slug for m in SERVICE_MODULES}
    for slug, folder in entries:
        assert slug in backend_slugs, f"registry.js의 '{slug}'에 대응하는 백엔드 모듈이 없습니다"
        assert folder == app_name(slug), f"registry.js '{slug}'는 './{app_name(slug)}'를 가리켜야 합니다"
        assert (AI_APPS / folder).is_dir(), f"frontend/src/ai_apps/{folder}/ 폴더가 없습니다"


# ---------------------------------------------------------------- e2e isolation


def test_service_e2e_specs_mock_only_their_own_route():
    route_re = re.compile(r"\.route\(\s*['\"`]([^'\"`]+)['\"`]")
    for spec in E2E_APPS.glob("*.spec.ts"):
        if spec.name.startswith("_"):
            continue
        slug = spec.name.removesuffix(".spec.ts")
        for pattern in route_re.findall(spec.read_text(encoding="utf-8")):
            if "ai-apps" in pattern:
                assert f"/api/ai-apps/{slug}/" in pattern, (
                    f"{spec.name}: 모킹 범위는 '**/api/ai-apps/{slug}/**'로 한정해야 합니다 (현재: {pattern})"
                )
