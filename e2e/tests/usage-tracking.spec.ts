import { test, expect } from '@playwright/test';
import {
  BACKEND_URL,
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Usage Tracking (TC-04)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-04: records click count and connection duration on explicit return and keepalive tab close', async ({
    browser,
    request,
  }) => {
    const user = {
      username: 'tracker01',
      name: '트래커',
      email: 'tracker01@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    const context = await browser.newContext();
    const page = await context.newPage();

    await loginViaUI(page, {
      username: user.username,
      password: user.password,
    });

    // Click app-03 and wait for /api/usage/start
    const [startRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/usage/start') &&
          res.request().method() === 'POST'
      ),
      page.getByTestId('service-icon-app-03').click(),
    ]);
    expect(startRes.status()).toBe(200);
    await expect(page).toHaveURL(/\/apps\/app-03/);

    // Wait > 3 seconds so elapsed duration >= 3s
    await page.waitForTimeout(3300);

    const [endRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/usage/end') &&
          res.request().method() === 'POST'
      ),
      page.locator('header a[href="/"]').click(),
    ]);
    expect(endRes.status()).toBe(200);
    const endBody = await endRes.json();
    expect(endBody.duration_seconds).toBeGreaterThanOrEqual(3);
    await expect(page).toHaveURL('/');

    // Verify dashboard reflects click_count = 1 and duration >= 3
    const token = await page.evaluate(() => localStorage.getItem('access_token'));
    const dashRes = await request.get(`${BACKEND_URL}/api/services/dashboard`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const dash = await dashRes.json();
    const app03Personal = dash.personal_top3.find((s: any) => s.slug === 'app-03');
    expect(app03Personal).toBeTruthy();
    expect(app03Personal.my_clicks).toBe(1);
    expect(app03Personal.my_duration_seconds).toBeGreaterThanOrEqual(3);

    // Test tab force close (keepalive)
    await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/usage/start') &&
          res.request().method() === 'POST'
      ),
      page.getByTestId('service-icon-app-03').click(),
    ]);
    await page.waitForTimeout(2200);

    const endReqPromise = context.waitForEvent('request', (req) =>
      req.url().includes('/api/usage/end')
    );
    await page.close({ runBeforeUnload: true });
    await endReqPromise;

    await expect
      .poll(async () => {
        const dashResAfterClose = await request.get(
          `${BACKEND_URL}/api/services/dashboard`,
          {
            headers: { Authorization: `Bearer ${token}` },
          }
        );
        const dashAfter = await dashResAfterClose.json();
        const app03After = dashAfter.personal_top3.find(
          (s: any) => s.slug === 'app-03'
        );
        // 탭을 닫을 때 보낸 종료 요청은 조금 늦게 저장된다. 클릭 수만 보고 넘어가면
        // 이용 시간이 더해지기 전 값을 읽으므로, 시간까지 저장될 때를 기다린다.
        return (
          app03After?.my_clicks === 2 && app03After.my_duration_seconds >= 5
        );
      })
      .toBe(true);

    const dashResAfterClose = await request.get(
      `${BACKEND_URL}/api/services/dashboard`,
      {
        headers: { Authorization: `Bearer ${token}` },
      }
    );
    const dashAfter = await dashResAfterClose.json();
    const app03After = dashAfter.personal_top3.find(
      (s: any) => s.slug === 'app-03'
    );
    expect(app03After.my_clicks).toBe(2);
    expect(app03After.my_duration_seconds).toBeGreaterThanOrEqual(5);

    await context.close();
  });
});
