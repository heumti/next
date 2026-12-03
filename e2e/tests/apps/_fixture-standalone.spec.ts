import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone fixture spec (서비스별 단독 스펙 예시)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('fx-01 mounts independently with scoped mock', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'fx01_only',
      name: '픽스처단독',
      email: 'fx01_only@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/fx-01/**', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          slug: 'fx-01',
          status: 'placeholder',
          message: '단독 모킹 응답 정상 확인',
        }),
      });
    });

    await page.getByTestId('service-icon-fx-01').click();
    await expect(page).toHaveURL(/\/apps\/fx-01/);
    await expect(page.getByText('단독 모킹 응답 정상 확인')).toBeVisible();
    await expect(page.getByTestId('connection-timer')).toBeVisible();
  });
});
