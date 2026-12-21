import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Service Fault Isolation (TC-07)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-07: error in app-01 is isolated to ServiceErrorBoundary and does not affect app-02', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'isouser',
      name: '격리유저',
      email: 'isouser@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Inject forced 500 ONLY on app-01 AI endpoint
    await page.route('**/api/ai-apps/app-01/**', async (route) => {
      await route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'Injected 500 error for app-01' }),
      });
    });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
    await expect(page.getByTestId('fallback-back-to-dashboard-btn')).toBeVisible();

    // Return to dashboard and open app-02 — must work cleanly
    await page.getByTestId('fallback-back-to-dashboard-btn').click();
    await expect(page).toHaveURL('/');

    await page.getByTestId('service-icon-app-02').click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (
      await prereqProceed
        .waitFor({ state: 'visible', timeout: 2000 })
        .then(() => true)
        .catch(() => false)
    ) {
      await prereqProceed.click();
    }
    await expect(page).toHaveURL(/\/apps\/app-02/);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId('app-workspace-app-02')).toBeVisible();
    await expect(page.getByTestId('connection-timer')).toBeVisible();
  });
});
