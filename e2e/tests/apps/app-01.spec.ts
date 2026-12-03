import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone App-01 Spec (AI Story Tree Builder)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('app-01 mounts AI Story Tree Builder independently with scoped mock', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'app01_only',
      name: '앱01단독',
      email: 'app01_only@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/app-01/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          slug: 'app-01',
          status: 'ok',
          result: { projects: [] },
        }),
      });
    });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await expect(page.getByTestId('story-tree-app')).toBeVisible();
    await expect(page.getByTestId('story-draft-step')).toBeVisible();
    await expect(page.getByTestId('connection-timer')).toBeVisible();
  });
});
