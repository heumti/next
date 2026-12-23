import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Global AI Model Failure Alert Spec', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('displays global alert with exact failure reason when an AI service call fails and allows dismissing it', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'ai_err_e2e_user',
      name: '오류테스트유저',
      email: 'ai_err_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Open Formeter (app-18)
    await page.getByTestId('service-icon-app-18').click();
    await expect(page).toHaveURL(/\/apps\/app-18/);
    await expect(page.getByTestId('formeter-app')).toBeVisible();

    // Simulate AI model failure (HTTP 502) with specific cause
    await page.route('**/api/ai-apps/app-18/run', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'generate_rule') {
        await route.fulfill({
          status: 502,
          contentType: 'application/json',
          body: JSON.stringify({
            detail: 'AI 서비스(app-18) 모델 호출 실패 [AuthenticationError]: Incorrect API key provided',
          }),
        });
        return;
      }
      await route.continue();
    });

    await page.getByTestId('formeter-before-input').fill('A : 1');
    await page.getByTestId('formeter-after-input').fill('<b>A</b> 1');
    await page.getByTestId('formeter-generate-rule-btn').click();

    // Verify global alert banner appears with exact reason
    const alert = page.getByTestId('ai-error-alert');
    await expect(alert).toBeVisible({ timeout: 8000 });
    await expect(alert).toContainText('AI 모델 호출 실패');
    await expect(alert).toContainText('app-18');
    await expect(alert).toContainText('HTTP 502');
    await expect(page.getByTestId('ai-error-alert-reason')).toContainText(
      'Incorrect API key provided'
    );

    // Dismiss alert
    await page.getByTestId('ai-error-alert-close').click();
    await expect(alert).toHaveCount(0);
  });
});
