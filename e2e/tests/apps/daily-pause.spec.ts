import { test, expect } from '@playwright/test';
import { execFileSync } from 'child_process';
import fs from 'fs';
import path from 'path';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// daily-pause 단독 스펙: npx playwright test tests/apps/daily-pause.spec.ts
// 모킹은 반드시 '**/api/ai-apps/daily-pause/**' 로만 한정합니다.
const SLUG = 'daily-pause';
const user = {
  username: 'daily_pause_e2e',
  name: '오늘의 쉼표 E2E',
  email: 'daily_pause_e2e@example.com',
  password: 'Password!123',
};

// 타로 '하루 한 번' 기록은 포털 DB가 아니라 서비스 전용 DB 파일에 있어 resetTestDb()가 비우지 않는다.
// 비우지 않으면 회원이 지워진 뒤 같은 번호로 다시 만들어진 사용자가 이전 실행에서 고른 카드에 잠긴다.
// (백엔드가 파일을 열어 두고 있어 파일을 지우지 않고 표 내용만 비운다.)
function resetServiceDb() {
  const backendDir = path.resolve(__dirname, '../../../backend');
  const dbPath = path.join(backendDir, 'service_dbs', 'daily_pause.test_app.db');
  if (!fs.existsSync(dbPath)) return;
  const script = `
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
if conn.execute("SELECT 1 FROM sqlite_master WHERE name='app_daily_pause_tarot_draws'").fetchone():
    conn.execute("DELETE FROM app_daily_pause_tarot_draws")
conn.commit()
conn.close()
`;
  execFileSync(path.join(backendDir, '.venv', 'Scripts', 'python.exe'), ['-c', script, dbPath], { cwd: backendDir });
}

test.describe('오늘의 쉼표 (daily-pause)', () => {
  test.beforeEach(async ({ page, request }) => {
    resetTestDb();
    resetServiceDb();
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });
    await page.getByTestId(`service-icon-${SLUG}`).first().click();
    await expect(page).toHaveURL(new RegExp(`/apps/${SLUG}`));
    await expect(page.getByTestId(`app-workspace-${SLUG}`)).toBeVisible();
  });

  test('별자리 운세를 보여 준다 (백엔드 Mock 모드)', async ({ page }) => {
    await page.getByTestId(`${SLUG}-zodiac-month`).selectOption('3');
    await page.getByTestId(`${SLUG}-zodiac-day`).selectOption('14');
    await page.getByTestId(`${SLUG}-zodiac-submit`).click();

    const result = page.getByTestId(`${SLUG}-fortune-result`);
    await expect(result).toBeVisible();
    await expect(result).toContainText('물고기자리');
    await expect(page.getByTestId(`${SLUG}-fortune-message`)).toContainText('(예시 문장)');
  });

  test('사주 일주와 시주를 보여 준다', async ({ page }) => {
    await page.getByTestId(`${SLUG}-tab-saju`).click();
    await page.getByTestId(`${SLUG}-saju-date`).fill('2000-01-01');
    await page.getByTestId(`${SLUG}-saju-hour`).selectOption('12');
    await page.getByTestId(`${SLUG}-saju-submit`).click();

    const result = page.getByTestId(`${SLUG}-fortune-result`).filter({ hasText: '일주' });
    await expect(result).toBeVisible();
    await expect(result).toContainText('戊午');
    await expect(result).toContainText('시주');
  });

  test('일하는 스타일: 안내 → 40문항 → 결과', async ({ page }) => {
    await page.getByTestId(`${SLUG}-tab-test`).click();
    await expect(page.getByTestId(`${SLUG}-test-notice`)).toContainText('따돌리는');
    await page.getByTestId(`${SLUG}-test-start`).click();

    // 고르면 다음 문항으로 넘어간다. 40개 모두 '확실히 A'로 답한다.
    for (let i = 1; i <= 40; i++) {
      await expect(page.getByTestId(`${SLUG}-test-progress`)).toHaveText(`${i} / 40`);
      await page.getByTestId(`${SLUG}-test-option-2`).click();
    }
    // 이전으로 돌아가도 답이 남아 있다
    await page.getByTestId(`${SLUG}-test-prev`).click();
    await expect(page.getByTestId(`${SLUG}-test-option-2`)).toHaveAttribute('aria-checked', 'true');

    await page.getByTestId(`${SLUG}-test-submit`).click();
    await expect(page.getByTestId(`${SLUG}-test-result`)).toBeVisible();
    await expect(page.getByTestId(`${SLUG}-test-type-code`)).toHaveText(/^[ST][PR][DC][QX]$/);
  });

  test('타로: 섞기 → 22장 펼치기 → 세 장 고르기 → 그림 카드, 새로고침하면 오늘 뽑은 카드로 잠긴다', async ({ page }) => {
    await page.getByTestId(`${SLUG}-tab-tarot`).click();
    await page.getByTestId(`${SLUG}-tarot-topic-work`).click();
    await page.getByTestId(`${SLUG}-tarot-spread-three`).click();
    await page.getByTestId(`${SLUG}-tarot-shuffle`).click();

    // 섞기가 끝나면 뒷면 22장이 펼쳐진다
    await expect(page.locator(`[data-testid^="${SLUG}-tarot-slot-"]`)).toHaveCount(22);
    const open = page.getByTestId(`${SLUG}-tarot-open`);
    await expect(open).toBeDisabled();
    // 부채꼴에서는 카드가 겹쳐 있어 마우스로 가운데를 누르면 옆 카드가 눌린다. 키보드(Enter)로 고른다 — 키보드 접근성 확인도 겸한다.
    const pick = (i: number) => page.getByTestId(`${SLUG}-tarot-slot-${i}`).press('Enter');
    for (const i of [3, 11, 18]) {
      await pick(i);
    }
    // 세 장을 다 고르면 나머지 카드는 더 고를 수 없고, 고른 카드를 다시 누르면 취소된다
    await expect(page.getByTestId(`${SLUG}-tarot-slot-0`)).toBeDisabled();
    await pick(18);
    await expect(open).toBeDisabled();
    await pick(20);
    await expect(page.getByTestId(`${SLUG}-tarot-slot-20`)).toHaveAttribute('aria-pressed', 'true');
    await open.click();

    for (let i = 0; i < 3; i++) {
      await expect(page.getByTestId(`${SLUG}-tarot-card-${i}`)).toBeVisible();
      await expect(page.getByTestId(`${SLUG}-tarot-image-${i}`)).toHaveAttribute('src', /\d\d.*\.jpg/);
    }
    await expect(page.getByTestId(`${SLUG}-tarot-card-0`)).toContainText('지금');
    await expect(page.getByTestId(`${SLUG}-tarot-message`)).toContainText('(예시 문장) 오늘 당신에게 온 카드는');
    await expect(page.getByTestId(`${SLUG}-tarot-attribution`)).toContainText('public domain');
    await expect(page.getByTestId(`${SLUG}-tarot-locked`)).toHaveCount(0);
    const first = await page.getByTestId(`${SLUG}-tarot-message`).textContent();

    // 새로고침 뒤 같은 주제·방식으로 들어가면 섞기 없이 오늘 뽑은 카드가 바로 나온다
    await page.reload();
    await page.getByTestId(`${SLUG}-tab-tarot`).click();
    await page.getByTestId(`${SLUG}-tarot-topic-work`).click();
    await page.getByTestId(`${SLUG}-tarot-spread-three`).click();
    await expect(page.getByTestId(`${SLUG}-tarot-locked`)).toContainText('오늘 이미 뽑은 카드');
    await expect(page.getByTestId(`${SLUG}-tarot-shuffle`)).toHaveCount(0);
    await expect(page.getByTestId(`${SLUG}-tarot-message`)).toHaveText(first ?? '');
  });

  test('서비스 오류는 이 앱 안에서만 격리된다', async ({ page }) => {
    await page.route('**/api/ai-apps/daily-pause/**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'injected' }),
      })
    );
    await page.getByTestId(`${SLUG}-zodiac-month`).selectOption('7');
    await page.getByTestId(`${SLUG}-zodiac-day`).selectOption('1');
    await page.getByTestId(`${SLUG}-zodiac-submit`).click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
  });
});
