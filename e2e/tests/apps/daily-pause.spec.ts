import { test, expect } from '@playwright/test';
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

test.describe('오늘의 쉼표 (daily-pause)', () => {
  test.beforeEach(async ({ page, request }) => {
    resetTestDb();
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

  test('타로: 주제·방식을 골라 세 장을 뒤집고, 다시 뽑아도 같은 카드다', async ({ page }) => {
    await page.getByTestId(`${SLUG}-tab-tarot`).click();
    await page.getByTestId(`${SLUG}-tarot-topic-work`).click();
    await page.getByTestId(`${SLUG}-tarot-spread-three`).click();
    await page.getByTestId(`${SLUG}-tarot-draw`).click();

    for (let i = 0; i < 3; i++) {
      await expect(page.getByTestId(`${SLUG}-tarot-card-${i}`)).toBeVisible();
    }
    await expect(page.getByTestId(`${SLUG}-tarot-card-0`)).toContainText('지금');
    await expect(page.getByTestId(`${SLUG}-tarot-message`)).toContainText('(예시 문장) 오늘 당신에게 온 카드는');
    const first = await page.getByTestId(`${SLUG}-tarot-message`).textContent();

    // 같은 날 같은 주제로 다시 뽑으면 같은 카드·같은 풀이 (다시 뽑기로 카드를 바꿀 수 없다)
    await page.getByTestId(`${SLUG}-tarot-draw`).click();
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
