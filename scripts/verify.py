"""하네스 검증 러너 (완료 기준 = 이 스크립트 통과).

  python scripts/verify.py --service <slug>   1단계 단독 검증 → 2단계 전체 회귀 검증 (DESIGN.md §7.5)
  python scripts/verify.py --service <slug> --stage1   단독 검증만 (개발 중 빠른 반복)
  python scripts/verify.py --all              코어 변경 시: 전체 회귀 검증

backend/.env 실값 없이 동작합니다 (pytest는 conftest, E2E는 playwright.config.ts가 테스트 값을 주입).
"""

import argparse
import os
import subprocess
import sys
import time
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness.naming import REPO_ROOT, pkg_name, service_paths, validate_slug  # noqa: E402

BACKEND = REPO_ROOT / "backend"
FRONTEND = REPO_ROOT / "frontend"
E2E = REPO_ROOT / "e2e"
VENV_PY = BACKEND / ".venv" / ("Scripts/python.exe" if os.name == "nt" else "bin/python")
NPX = "npx.cmd" if os.name == "nt" else "npx"
NPM = "npm.cmd" if os.name == "nt" else "npm"


def run_step(label: str, cmd: list[str], cwd: Path, results: list) -> bool:
    print(f"\n=== {label} ===\n$ {' '.join(cmd)}  (cwd={cwd.relative_to(REPO_ROOT).as_posix() or '.'})", flush=True)
    start = time.time()
    proc = subprocess.run(cmd, cwd=cwd)
    ok = proc.returncode == 0
    results.append((label, ok, time.time() - start))
    return ok


def summary(results: list) -> int:
    print("\n=== 검증 요약 ===")
    for label, ok, secs in results:
        print(f"  [{'PASS' if ok else 'FAIL'}] {label} ({secs:.1f}s)")
    failed = [r for r in results if not r[1]]
    print("\n결과: " + ("통과" if not failed else f"실패 {len(failed)}건"))
    return 1 if failed else 0


def main() -> int:
    parser = argparse.ArgumentParser()
    group = parser.add_mutually_exclusive_group(required=True)
    group.add_argument("--service")
    group.add_argument("--all", action="store_true")
    parser.add_argument("--stage1", action="store_true", help="--service와 함께: 단독 검증만 실행")
    parser.add_argument("--skip-e2e", action="store_true", help="E2E 생략 (최종 완료 판정에는 사용 금지)")
    args = parser.parse_args()

    if not VENV_PY.exists():
        print(f"backend/.venv가 없습니다: {VENV_PY}")
        return 1

    results: list = []
    py = str(VENV_PY)

    if args.service:
        slug = args.service
        validate_slug(slug)
        paths = service_paths(slug)
        backend_test = Path(paths["backend_test"]).relative_to("backend").as_posix()
        e2e_spec = Path(paths["e2e_spec"]).relative_to("e2e").as_posix()

        print(f"## 1단계: {slug} 단독 검증")
        stage1 = [
            run_step("경계 검사 (test_boundaries)", [py, "-m", "pytest", "-q", "tests/test_boundaries.py"], BACKEND, results),
            run_step(f"백엔드 단독 ({backend_test})", [py, "-m", "pytest", "-q", backend_test], BACKEND, results),
            run_step("프론트엔드 빌드", [NPM, "run", "build", "--silent"], FRONTEND, results),
        ]
        if not args.skip_e2e:
            stage1.append(run_step(f"E2E 단독 ({e2e_spec})", [NPX, "playwright", "test", e2e_spec], E2E, results))
        if not all(stage1) or args.stage1:
            if not all(stage1):
                print("\n1단계 실패: 2단계(전체 회귀)를 건너뜁니다.")
            return summary(results)
        print(f"\n## 2단계: 타 서비스 무영향 전체 회귀 검증 ({pkg_name(slug)})")
    else:
        print("## 전체 회귀 검증")
        run_step("프론트엔드 빌드", [NPM, "run", "build", "--silent"], FRONTEND, results)

    run_step("백엔드 전체 (pytest)", [py, "-m", "pytest", "-q"], BACKEND, results)
    if not args.skip_e2e:
        run_step("E2E 전체 (playwright)", [NPX, "playwright", "test"], E2E, results)
    return summary(results)


if __name__ == "__main__":
    sys.exit(main())
