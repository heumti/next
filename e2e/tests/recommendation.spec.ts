import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Recommendations & Layout (TC-05)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-05: top recommendations sit above all-services grid and reflect multi-user personal vs global rankings', async ({
    browser,
    request,
  }) => {
    const userA = {
      username: 'rec_user_a',
      name: '유저A',
      email: 'reca@example.com',
      password: 'Password!123',
    };
    const userB = {
      username: 'rec_user_b',
      name: '유저B',
      email: 'recb@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, userA);
    await registerUserViaApi(request, userB);

    const ctxA = await browser.newContext();
    const pageA = await ctxA.newPage();
    await loginViaUI(pageA, { username: userA.username, password: userA.password });

    // Verify layout position: personal & global Top 3 above all-services-section
    const personalBox = await pageA
      .getByTestId('personal-top3-section')
      .boundingBox();
    const globalBox = await pageA
      .getByTestId('global-top3-section')
      .boundingBox();
    const allBox = await pageA
      .getByTestId('all-services-section')
      .boundingBox();

    expect(personalBox).not.toBeNull();
    expect(globalBox).not.toBeNull();
    expect(allBox).not.toBeNull();
    expect(personalBox!.y).toBeLessThan(allBox!.y);
    expect(globalBox!.y).toBeLessThan(allBox!.y);

    for (let i = 0; i < 3; i++) {
      await expect(pageA.getByTestId(`personal-rec-item-${i}`)).toBeVisible();
      await expect(pageA.getByTestId(`global-rec-item-${i}`)).toBeVisible();
    }

    // User A clicks and stays in app-05 (x2), app-06, app-07
    for (const [slug, waitMs] of [
      ['app-05', 1500],
      ['app-05', 1500],
      ['app-06', 1200],
      ['app-07', 1000],
    ] as const) {
      await pageA.getByTestId(`service-icon-${slug}`).click();
      await expect(pageA).toHaveURL(new RegExp(`/apps/${slug}`));
      await pageA.waitForTimeout(waitMs);
      await pageA.getByTestId('back-to-dashboard-btn').click();
      await expect(pageA).toHaveURL('/');
    }

    // User B in separate context clicks app-02 exclusively
    const ctxB = await browser.newContext();
    const pageB = await ctxB.newPage();
    await loginViaUI(pageB, { username: userB.username, password: userB.password });

    await pageB.getByTestId('service-icon-app-02').click();
    await expect(pageB).toHaveURL(/\/apps\/app-02/);
    await pageB.waitForTimeout(1500);
    await pageB.getByTestId('back-to-dashboard-btn').click();
    await expect(pageB).toHaveURL('/');

    // User B personal top 1 should be app-02
    await expect(pageB.getByTestId('personal-rec-item-0')).toHaveAttribute(
      'data-slug',
      'app-02'
    );
    // Global top 3 should reflect combined usage (app-05 as #1)
    await expect(pageB.getByTestId('global-rec-item-0')).toHaveAttribute(
      'data-slug',
      'app-05'
    );

    await ctxA.close();
    await ctxB.close();
  });
});
