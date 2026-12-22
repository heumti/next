import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Spanish Study App E2E Spec (app-15)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('supports all English Study features in Spanish: locations, AI/custom situations, expressions, TTS, correction, translation, special condition, custom scene & review', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'spanish_e2e_user',
      name: '스페인어유저',
      email: 'spanish_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('service-category-section-역량강화')).toContainText('스페인어 공부');
    await page.getByTestId('service-icon-app-15').click();
    await expect(page).toHaveURL(/\/apps\/app-15/);
    await expect(page.getByTestId('english-study-title')).toHaveText('스페인어 공부');

    // 1) All key locations + Restaurant 6 situations + hover detail tooltip
    await expect(page.getByTestId('english-location-airport')).toBeVisible();
    await expect(page.getByTestId('english-location-custom')).toBeVisible();
    await page.getByTestId('english-location-restaurant').click();
    await expect(page.locator('[data-testid^="english-situation-restaurant_"]')).toHaveCount(6);
    await page.getByTestId('english-situation-restaurant_1').hover();
    await expect(page.getByTestId('english-situation-detail-restaurant_1')).toBeVisible();

    // 2) Generate AI extra situations
    await page.getByTestId('english-ai-hint-input').fill('채식 메뉴');
    await page.getByTestId('english-generate-situations-btn').click();
    await expect(page.locator('[data-testid^="english-situation-ai_"]').first()).toBeVisible({
      timeout: 8000,
    });

    // 3) Add custom situation and start conversation
    await page.getByTestId('english-custom-situation-input').fill('창가 자리 요청하기');
    await page.getByTestId('english-add-custom-situation-btn').click();
    await page.getByTestId('english-start-chat-btn').click();

    await expect(page.getByTestId('english-chat-view')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('english-scene-banner')).toBeVisible();
    await expect(page.getByTestId('english-scene-image')).toBeVisible();

    // 4) Recommended expressions toggle & draft TTS speak request
    await page.getByTestId('english-expressions-toggle-btn').click();
    await expect(page.getByTestId('english-recommended-expressions-panel')).toBeVisible();
    await page.getByTestId('english-recommended-expr-0').click();
    const speakReq = page.waitForRequest(
      (req) =>
        req.url().includes('/api/ai-apps/') &&
        req.method() === 'POST' &&
        req.postDataJSON()?.action === 'speak'
    );
    await page.getByTestId('english-draft-speak-btn').click();
    expect((await speakReq).postDataJSON()?.action).toBe('speak');

    // 5) Send awkward message -> correction icon & card
    await page.getByTestId('english-chat-input').fill('스테이크 하나 주세요.');
    await page.getByTestId('english-chat-send-btn').click();
    const correctionIcon = page.locator('[data-testid^="english-correction-icon-"]').first();
    await expect(correctionIcon).toBeVisible({ timeout: 8000 });
    await correctionIcon.click();
    await expect(page.locator('[data-testid^="english-correction-card-"]').first()).toContainText(
      '자연스러운 스페인어 예시문'
    );

    // 6) Korean translation toggle
    await page.locator('[data-testid^="english-translate-btn-"]').first().click();
    await expect(page.locator('[data-testid^="english-ko-translation-"]').first()).toBeVisible({
      timeout: 8000,
    });

    // 7) Mid-conversation special condition
    await page.getByTestId('english-special-condition-btn').click();
    await page.getByTestId('english-special-condition-input').fill('원하는 스테이크가 방금 품절됨');
    await page.getByTestId('english-special-condition-trigger-btn').click();
    await expect(page.getByTestId('english-active-special-banner')).toContainText(
      '원하는 스테이크가 방금 품절됨',
      { timeout: 8000 }
    );

    // 8) Custom location -> AI scene image badge
    await page.getByTestId('english-change-scenario-btn').click();
    await page.getByTestId('english-location-custom').click();
    await page.getByTestId('english-custom-location-input').fill('마드리드 카페');
    await page.getByTestId('english-start-chat-btn').click();
    await expect(page.getByTestId('english-scene-ai-badge')).toBeVisible({ timeout: 10000 });

    // 9) Review mode
    await page.getByTestId('english-change-scenario-btn').click();
    await page.getByTestId('english-review-btn').click();
    await expect(page.getByTestId('english-review-view')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('english-review-card')).toBeVisible();
  });
});
