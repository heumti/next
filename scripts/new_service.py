"""신규 AI 서비스 스캐폴드 생성기.

사용 예:
  backend/.venv/Scripts/python.exe scripts/new_service.py doc-summary --slot 3 \
      --name "문서 요약" --description "긴 문서를 핵심만 요약합니다" --icon FileText --color violet

생성물 (서비스가 소유하는 경로만):
  docs/services/{slug}.md                     서비스 설계서 (먼저 채운 뒤 구현)
  backend/app/ai_modules/{pkg}/               __init__.py, schema.py, prompt.py, handler.py
  backend/tests/apps/test_{pkg}.py            백엔드 단독 테스트
  frontend/src/ai_apps/{AppName}/index.jsx    전용 UI
  e2e/tests/apps/{slug}.spec.ts               E2E 단독 스펙
그리고 등록 지점 2곳(registry.py / registry.js)에 1줄씩 추가합니다.
"""

import argparse
import sys
from pathlib import Path

sys.path.insert(0, str(Path(__file__).resolve().parent))

from harness.naming import (  # noqa: E402
    REPO_ROOT,
    app_name,
    pkg_name,
    service_paths,
    validate_slug,
)

BACKEND_REGISTRY = REPO_ROOT / "backend/app/ai_modules/registry.py"
FRONTEND_REGISTRY = REPO_ROOT / "frontend/src/ai_apps/registry.js"


def _class_prefix(slug: str) -> str:
    return "".join(p.capitalize() for p in slug.split("-"))


def _insert_before(path: Path, marker: str, line: str) -> None:
    text = path.read_text(encoding="utf-8")
    if line.strip() in text:
        return
    idx = text.find(marker)
    if idx < 0:
        raise SystemExit(f"{path}에서 마커 '{marker}'를 찾지 못했습니다.")
    line_start = text.rfind("\n", 0, idx) + 1
    path.write_text(text[:line_start] + line + "\n" + text[line_start:], encoding="utf-8")


def _used_slots() -> dict[int, str]:
    import re

    text = BACKEND_REGISTRY.read_text(encoding="utf-8")
    used = {}
    for pkg in re.findall(r"from app\.ai_modules\.(\w+) import MODULE", text):
        init = REPO_ROOT / f"backend/app/ai_modules/{pkg}/__init__.py"
        m = re.search(r"slot\s*=\s*(\d+)", init.read_text(encoding="utf-8")) if init.exists() else None
        if m:
            used[int(m.group(1))] = pkg
    return used


def render(slug: str, slot: int, name: str, description: str, icon: str, color: str) -> dict[str, str]:
    pkg = pkg_name(slug)
    cls = _class_prefix(slug)
    app = app_name(slug)
    paths = service_paths(slug)
    slot_note = (
        f"placeholder 슬롯 app-{slot:02d}를 이 서비스로 전환합니다."
        if slot <= 8
        else "신규 슬롯으로 추가됩니다."
    )

    files: dict[str, str] = {}

    files[paths["spec_doc"]] = f"""# {name} (`{slug}`)

> 슬롯 {slot}: {slot_note}
> 이 문서를 먼저 채우고 사용자와 합의한 뒤 구현합니다. 구현 중 바뀐 결정은 여기에 반영합니다.

## 1. 목적
- {description}

## 2. 사용자 시나리오
1. 사용자가 대시보드에서 `{name}` 아이콘을 클릭한다.
2. (작성 필요)

## 3. 입출력 계약 (`POST /api/ai-apps/{slug}/run`)
| 구분 | 필드 | 타입 | 제약 | 설명 |
| :--- | :--- | :--- | :--- | :--- |
| 요청 | `prompt` | string | 1~4000자 | (작성 필요) |
| 응답 `result` | `answer` | string | | (작성 필요) |

검증 실패는 `422`, 서비스 내부 오류는 `502`(해당 서비스에만 격리)로 응답합니다.

## 4. 프롬프트 전략
- 모델: `OPENAI_DEFAULT_MODEL` (변경 시 사유 기재)
- 시스템 프롬프트 요지: (작성 필요)

## 5. 데이터 저장
- 전용 테이블: 없음 / 있음(`app_{pkg}_*`, 컬럼 정의 작성)

## 6. 필요한 코어 확장
- 없음 / 있음 → 이 서비스 브랜치가 아니라 `core/<주제>` 브랜치에서 먼저 처리 (예: SSE 스트리밍, 파일 업로드, 이미지 API)

## 7. 완료 기준
- [ ] `python scripts/verify.py --service {slug}` 1단계(단독) 통과
- [ ] 2단계(전체 회귀) 통과
- [ ] Mock 모드(`OPENAI_MOCK_MODE=true`)에서 결정적으로 동작
"""

    files[paths["backend_pkg"] + "__init__.py"] = f'''"""{name} 서비스 패키지. 설계: docs/services/{slug}.md

이 패키지는 app.core / app.db / app.ai_modules.base 만 참조합니다 (다른 서비스 import 금지).
"""

from app.ai_modules.base import ServiceModule

from .handler import run
from .schema import {cls}Request

MODULE = ServiceModule(
    slot={slot},
    slug="{slug}",
    name="{name}",
    description="{description}",
    icon_key="{icon}",
    badge_color="{color}",
    handler=run,
    request_model={cls}Request,
)
'''

    files[paths["backend_pkg"] + "schema.py"] = f'''from pydantic import BaseModel, Field


class {cls}Request(BaseModel):
    prompt: str = Field(min_length=1, max_length=4000)


class {cls}Response(BaseModel):
    answer: str
'''

    files[paths["backend_pkg"] + "prompt.py"] = f'''from .schema import {cls}Request

SYSTEM_PROMPT = "당신은 {name} 서비스입니다. (docs/services/{slug}.md 4장에 맞춰 작성)"


def build_messages(req: {cls}Request) -> list[dict[str, str]]:
    return [
        {{"role": "system", "content": SYSTEM_PROMPT}},
        {{"role": "user", "content": req.prompt}},
    ]
'''

    files[paths["backend_pkg"] + "handler.py"] = f'''from app.ai_modules.base import ServiceContext

from .prompt import build_messages
from .schema import {cls}Request, {cls}Response


async def run(req: {cls}Request, ctx: ServiceContext) -> {cls}Response:
    answer = await ctx.openai.chat_completion(build_messages(req))
    return {cls}Response(answer=answer)
'''

    files[paths["backend_test"]] = f'''"""{slug} 단독 테스트: pytest tests/apps/test_{pkg}.py"""

SLUG = "{slug}"
RUN_URL = f"/api/ai-apps/{{SLUG}}/run"


def _headers(client) -> dict[str, str]:
    user = {{
        "username": "{pkg[:20]}_user",
        "name": "{name} 테스터",
        "email": "{pkg}_user@example.com",
        "password": "Password!123",
    }}
    client.post("/api/auth/register", json=user)
    token = client.post(
        "/api/auth/login",
        json={{"username": user["username"], "password": user["password"]}},
    ).json()["access_token"]
    return {{"Authorization": f"Bearer {{token}}"}}


def test_{pkg}_is_listed_on_dashboard(client):
    dash = client.get("/api/services/dashboard", headers=_headers(client)).json()
    assert SLUG in {{s["slug"] for s in dash["all_services"]}}


def test_{pkg}_runs_in_mock_mode(client):
    r = client.post(RUN_URL, headers=_headers(client), json={{"prompt": "테스트 입력"}})
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "ok"
    assert body["result"]["answer"]


def test_{pkg}_rejects_invalid_payload(client):
    r = client.post(RUN_URL, headers=_headers(client), json={{}})
    assert r.status_code == 422
'''

    files[paths["frontend_app"] + "index.jsx"] = f"""import {{ useState }} from 'react';
import apiClient from '../../api/client';
import {{ ServiceBadgeIcon }} from '../../components/ServiceIconCard';

// {name} 전용 UI. 이 폴더 밖의 다른 AI 앱, pages/, context/ 는 참조하지 않습니다.
export default function {app}({{ service }}) {{
  const [prompt, setPrompt] = useState('');
  const [answer, setAnswer] = useState('');
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const [fatalError, setFatalError] = useState(null);

  if (fatalError) {{
    throw fatalError; // ServiceErrorBoundary가 이 앱 안에서만 격리 처리
  }}

  const handleSubmit = async (e) => {{
    e.preventDefault();
    setLoading(true);
    setError('');
    try {{
      const res = await apiClient.post(`/api/ai-apps/${{service.slug}}/run`, {{ prompt }});
      setAnswer(res.data?.result?.answer ?? '');
    }} catch (err) {{
      const status = err.response?.status;
      if (!status || status >= 500) {{
        setFatalError(new Error(err.response?.data?.detail || '서비스 오류'));
        return;
      }}
      setError('입력값을 확인해 주세요.');
    }} finally {{
      setLoading(false);
    }}
  }};

  return (
    <div className="rounded-2xl bg-white border border-slate-200 shadow-sm p-8">
      <div className="flex items-start gap-4 mb-6">
        <ServiceBadgeIcon iconKey={{service.icon_key}} badgeColor={{service.badge_color}} />
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{{service.name}}</h1>
          <p className="text-sm text-slate-500 mt-1">{{service.description}}</p>
        </div>
      </div>

      <form onSubmit={{handleSubmit}} className="space-y-3">
        <textarea
          data-testid="{slug}-input"
          value={{prompt}}
          onChange={{(e) => setPrompt(e.target.value)}}
          rows={{5}}
          className="w-full rounded-lg border border-slate-300 p-3 text-sm"
          placeholder="내용을 입력하세요"
        />
        <button
          type="submit"
          data-testid="{slug}-submit"
          disabled={{loading || !prompt.trim()}}
          className="rounded-lg bg-slate-900 text-white px-4 py-2 text-sm font-medium disabled:opacity-50"
        >
          {{loading ? '처리 중...' : '실행'}}
        </button>
      </form>

      {{error && (
        <p data-testid="{slug}-error" className="mt-3 text-sm text-red-600">
          {{error}}
        </p>
      )}}
      {{answer && (
        <div
          data-testid="{slug}-result"
          className="mt-6 rounded-xl bg-slate-50 border border-slate-200 p-4 text-sm whitespace-pre-wrap"
        >
          {{answer}}
        </div>
      )}}
    </div>
  );
}}
"""

    files[paths["e2e_spec"]] = f"""import {{ test, expect }} from '@playwright/test';
import {{
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
}} from '../../fixtures/auth.fixture';

// {slug} 단독 스펙: npx playwright test tests/apps/{slug}.spec.ts
// 모킹은 반드시 '**/api/ai-apps/{slug}/**' 로만 한정합니다.
const SLUG = '{slug}';
const user = {{
  username: '{pkg[:20]}_e2e',
  name: '{name} E2E',
  email: '{pkg}_e2e@example.com',
  password: 'Password!123',
}};

test.describe('{name} ({slug})', () => {{
  test.beforeEach(async ({{ page, request }}) => {{
    resetTestDb();
    await registerUserViaApi(request, user);
    await loginViaUI(page, {{ username: user.username, password: user.password }});
  }});

  test('대시보드에서 진입해 실행 결과를 표시한다 (백엔드 Mock 모드)', async ({{ page }}) => {{
    await page.getByTestId(`service-icon-${{SLUG}}`).first().click();
    await expect(page).toHaveURL(new RegExp(`/apps/${{SLUG}}`));
    await expect(page.getByTestId(`app-workspace-${{SLUG}}`)).toBeVisible();

    await page.getByTestId(`${{SLUG}}-input`).fill('E2E 테스트 입력');
    await page.getByTestId(`${{SLUG}}-submit`).click();
    await expect(page.getByTestId(`${{SLUG}}-result`)).toBeVisible();
  }});

  test('서비스 오류는 이 앱 안에서만 격리된다', async ({{ page }}) => {{
    await page.route('**/api/ai-apps/{slug}/**', (route) =>
      route.fulfill({{
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({{ detail: 'injected' }}),
      }})
    );
    await page.getByTestId(`service-icon-${{SLUG}}`).first().click();
    await page.getByTestId(`${{SLUG}}-input`).fill('오류 주입');
    await page.getByTestId(`${{SLUG}}-submit`).click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
  }});
}});
"""
    return files


def main() -> None:
    parser = argparse.ArgumentParser(description="신규 AI 서비스 스캐폴드 생성")
    parser.add_argument("slug")
    parser.add_argument("--slot", type=int, required=True, help="1~8: placeholder 전환, 9+: 신규 슬롯")
    parser.add_argument("--name", required=True)
    parser.add_argument("--description", required=True)
    parser.add_argument("--icon", default="Sparkles", help="ServiceIconCard.jsx ICON_MAP 키")
    parser.add_argument("--color", default="indigo", help="ServiceIconCard.jsx COLOR_MAP 키")
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    validate_slug(args.slug)
    if args.slot < 1:
        raise SystemExit("--slot은 1 이상이어야 합니다.")
    used = _used_slots()
    if args.slot in used and used[args.slot] != pkg_name(args.slug):
        raise SystemExit(f"slot {args.slot}은 이미 '{used[args.slot]}' 서비스가 사용 중입니다.")

    files = render(args.slug, args.slot, args.name, args.description, args.icon, args.color)
    existing = [p for p in files if (REPO_ROOT / p).exists()]
    if existing:
        raise SystemExit("이미 존재하는 파일이 있어 중단합니다:\n  " + "\n  ".join(existing))

    pkg = pkg_name(args.slug)
    reg_lines = [
        (BACKEND_REGISTRY, "# --- END SERVICE MODULE IMPORTS ---",
         f"from app.ai_modules.{pkg} import MODULE as {pkg}_module"),
        (BACKEND_REGISTRY, "# --- END SERVICE MODULES ---", f"    {pkg}_module,"),
        (FRONTEND_REGISTRY, "// --- END SERVICE APPS ---",
         f"  '{args.slug}': lazy(() => import('./{app_name(args.slug)}')),"),
    ]

    for rel in files:
        print(("[dry-run] " if args.dry_run else "") + "create " + rel)
    for path, _, line in reg_lines:
        print(("[dry-run] " if args.dry_run else "") + f"register {path.relative_to(REPO_ROOT).as_posix()}: {line.strip()}")
    if args.dry_run:
        return

    for rel, content in files.items():
        target = REPO_ROOT / rel
        target.parent.mkdir(parents=True, exist_ok=True)
        target.write_text(content, encoding="utf-8")
    for path, marker, line in reg_lines:
        _insert_before(path, marker, line)

    print(f"\n완료. 다음 단계: docs/services/{args.slug}.md 작성 → 구현 → python scripts/verify.py --service {args.slug}")


if __name__ == "__main__":
    main()
