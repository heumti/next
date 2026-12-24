import { test, expect } from '@playwright/test';
import {
  BACKEND_URL,
  loginViaUI,
  registerViaUI,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Auth Guard & Registration (TC-01, TC-02)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-01: unauthenticated access to /, /admin, /apps/app-01 is blocked and redirected to /login', async ({
    page,
    request,
  }) => {
    for (const route of ['/', '/admin', '/apps/app-01']) {
      await page.goto(route);
      await expect(page).toHaveURL(/\/login$/);
      await expect(page.getByTestId('all-services-section')).toHaveCount(0);
    }

    const apiRes = await request.get(`${BACKEND_URL}/api/services/dashboard`);
    expect(apiRes.status()).toBe(401);
  });

  test('TC-02: register with ID/name/email, login, and block duplicate email (case-insensitive)', async ({
    page,
  }) => {
    const user1 = {
      username: 'hong123',
      name: '홍길동',
      email: 'Hong@Example.com',
      password: 'Password!123',
    };

    await registerViaUI(page, user1);
    await expect(page).toHaveURL(/\/login$/);

    await loginViaUI(page, {
      username: user1.username,
      password: user1.password,
    });
    await expect(page.getByTestId('header-settings-btn')).toBeVisible();
    await expect(page.getByTestId('logout-btn')).toBeVisible();

    await page.getByTestId('logout-btn').click();
    await expect(page).toHaveURL(/\/login$/);

    // Attempt to re-register with different username but same email (different casing)
    const [regResponse] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/auth/register') &&
          res.request().method() === 'POST'
      ),
      registerViaUI(page, {
        username: 'different_id',
        name: '다른사람',
        email: 'hong@example.com',
        password: 'Password!123',
      }),
    ]);

    expect(regResponse.status()).toBe(409);
    await expect(page.getByTestId('register-error')).toBeVisible();
    await expect(page.getByTestId('register-error')).toContainText(
      '이미 등록된 이메일'
    );
  });
});
