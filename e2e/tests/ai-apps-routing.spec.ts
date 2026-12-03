import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('All AI Apps Routing (TC-06)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-06: clicking every AI app icon mounts /apps/{slug} without error', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'router_user',
      name: '라우터유저',
      email: 'router@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('all-services-section')).toBeVisible();
    await expect(page.getByTestId('service-icon-app-01')).toBeVisible();

    const allIcons = page.locator('[data-testid^="service-icon-"]');
    const count = await allIcons.count();
    expect(count).toBeGreaterThanOrEqual(8);

    const slugs: string[] = [];
    for (let i = 0; i < count; i++) {
      const testId = await allIcons.nth(i).getAttribute('data-testid');
      if (testId) slugs.push(testId.replace('service-icon-', ''));
    }

    for (const slug of slugs) {
      await page.getByTestId(`service-icon-${slug}`).click();
      await expect(page).toHaveURL(new RegExp(`/apps/${slug}`));
      await expect(page.getByTestId(`app-workspace-${slug}`)).toBeVisible();
      await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
      await page.getByTestId('back-to-dashboard-btn').click();
      await expect(page).toHaveURL('/');
    }
  });
});
