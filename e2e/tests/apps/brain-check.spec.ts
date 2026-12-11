import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// brain-check 단독 스펙: npx playwright test tests/apps/brain-check.spec.ts
// 모킹은 반드시 '**/api/ai-apps/app-12/**' 로만 한정합니다.
// 백엔드는 Mock 모드라 AI를 부르지 않고, 문제는 판마다 seed가 달라 특정 정답에 기대지 않습니다.
// SLUG: 포털에 등록된 서비스 주소 (개발 포털 'brain-check', 팀 포털 'app-12').
// 화면 요소(data-testid)의 'brain-check-' 앞머리는 앱 안에서 정한 값이라 포털과 상관없이 같습니다.
const SLUG = 'app-12';
const user = {
  username: 'brain_check_e2e',
  name: '역량 게임 연습장 E2E',
  email: 'brain_check_e2e@example.com',
  password: 'Password!123',
};

// 이 서비스는 포털 DB와 다른 전용 DB 파일을 씁니다(db.py). 공용 resetTestDb()는 포털 DB만 비우므로,
// 이전 테스트의 기록이 같은 user id로 다시 보이지 않게 여기서 전용 DB도 비웁니다.
function resetServiceDb() {
  const backendDir = path.resolve(__dirname, '../../../backend');
  const candidates = [
    path.join(backendDir, 'service_dbs', 'brain_check.test_app.db'),
    path.join(backendDir, 'test_service_dbs', 'brain_check.db'),
  ];
  const script = `
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'app!_brain!_check!_%' ESCAPE '!'").fetchall():
    conn.execute(f'DELETE FROM "{name}"')
conn.commit()
conn.close()
`;
  candidates
    .filter((p) => fs.existsSync(p))
    .forEach((dbPath) =>
      execFileSync(path.join(backendDir, '.venv', 'Scripts', 'python.exe'), ['-c', script, dbPath], {
        cwd: backendDir,
      })
    );
}

test.describe('역량 게임 연습장 (brain-check)', () => {
  test.beforeEach(async ({ page, request }) => {
    resetTestDb();
    resetServiceDb();
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });
  });

  test('규칙 찾기 한 판을 끝내고 결과·AI 해설·기록을 본다', async ({ page }) => {
    await page.getByTestId(`service-icon-${SLUG}`).first().click();
    await expect(page).toHaveURL(new RegExp(`/apps/${SLUG}`));
    await expect(page.getByTestId(`app-workspace-${SLUG}`)).toBeVisible();

    await page.getByTestId('brain-check-game-rule').click();
    await page.getByTestId('brain-check-start').click();
    for (let i = 1; i <= 10; i += 1) {
      await expect(page.getByTestId('brain-check-progress')).toHaveText(`${i} / 10`);
      await page.getByTestId('brain-check-rule-option-0').click();
    }

    await expect(page.getByTestId('brain-check-result')).toBeVisible();
    // 정답이 판마다 달라 점수 값은 보지 않고 0~100의 10점 단위인지만 확인합니다.
    await expect(page.getByTestId('brain-check-score')).toHaveText(/^(100|[1-9]?0)$/);

    await page.getByTestId('brain-check-explain').click();
    await expect(page.getByTestId('brain-check-explanation')).toContainText('규칙 찾기');

    await page.getByTestId('brain-check-home').click();
    await expect(page.getByTestId('brain-check-history-item')).toHaveCount(1);
  });

  test('기억 짝 찾기: 단계를 골라 진행하고 결과에서 다음 단계를 추천받는다', async ({ page }) => {
    // ?speed=fast: 도형을 0.3초 간격으로 넘겨 한 판을 몇 초 안에 끝냅니다(채점 방식은 같음).
    await page.goto(`/apps/${SLUG}?speed=fast`);
    await page.getByTestId('brain-check-game-nback').click();
    // 기본은 2단계, 4단계를 고르면 안내 문구도 "4칸 전"으로 바뀝니다.
    await expect(page.getByTestId('brain-check-level-2')).toHaveAttribute('aria-checked', 'true');
    await page.getByTestId('brain-check-level-4').click();
    await expect(page.getByTestId('brain-check-intro')).toContainText('4칸 전');
    await page.getByTestId('brain-check-start').click();
    await expect(page.getByTestId('brain-check-nback')).toContainText('4단계');
    await expect(page.getByTestId('brain-check-progress')).toContainText('/ 24');

    // 다섯 번째 도형(4칸 전이 생기는 칸)부터 누를 수 있습니다. 0.3초마다 도형이 바뀌어 버튼 문구는 금방 돌아가므로 확인하지 않고,
    // 누른 칸의 채점 정확성은 백엔드 단독 테스트(test_nback_flow_and_history_filter)가 맡습니다.
    await expect(page.getByTestId('brain-check-nback-shape')).toHaveAttribute('data-index', /^([4-9]|1\d|2[0-3])$/);
    await page.keyboard.press('Space');

    await expect(page.getByTestId('brain-check-result')).toBeVisible({ timeout: 15_000 });
    await expect(page.getByTestId('brain-check-score')).toHaveText(/^\d{1,3}$/);
    await expect(page.getByTestId('brain-check-result')).toContainText('4단계');
    // 점수가 판마다 달라 추천 단계 숫자는 보지 않고, 추천 문구와 「N단계로 한 판 더」가 나오는지만 봅니다.
    await expect(page.getByTestId('brain-check-next-level')).toBeVisible();
    await expect(page.getByTestId('brain-check-retry')).toHaveText(/[3-5]단계로 한 판 더/);
  });

  test('서비스 오류는 이 앱 안에서만 격리된다', async ({ page }) => {
    await page.route('**/api/ai-apps/app-12/**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'injected' }),
      })
    );
    await page.getByTestId(`service-icon-${SLUG}`).first().click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
  });
});
