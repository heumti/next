import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Automatic Logout on Page Leave / Tab Close', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('automatically logs out when closing the tab and reopening the portal in a new tab', async ({
    browser,
    request,
  }) => {
    const user = {
      username: 'autologout_tab',
      name: '탭종료유저',
      email: 'autologout_tab@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    const context = await browser.newContext();
    const page1 = await context.newPage();

    await loginViaUI(page1, { username: user.username, password: user.password });
    await expect(page1.getByTestId('header-settings-btn')).toBeVisible();
    await expect(page1.getByTestId('logout-btn')).toBeVisible();

    // Close tab -> pagehide clears persistent token & tab sessionStorage is destroyed
    await page1.close({ runBeforeUnload: true });

    // Open a new tab to the portal in the same browser context -> must be logged out
    const page2 = await context.newPage();
    await page2.goto('/');
    await expect(page2).toHaveURL(/\/login$/);
    const tokens = await page2.evaluate(() => ({
      local: localStorage.getItem('access_token'),
      session: sessionStorage.getItem('access_token'),
    }));
    expect(tokens.local).toBeNull();
    expect(tokens.session).toBeNull();

    await context.close();
  });

  test('automatically logs out when navigating away from the page and returning via URL or Back', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'autologout_nav',
      name: '이탈유저',
      email: 'autologout_nav@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    // 1) Leave to about:blank and return via goto('/') -> automatically logged out
    await loginViaUI(page, { username: user.username, password: user.password });
    await expect(page.getByTestId('header-settings-btn')).toBeVisible();
    await expect(page.getByTestId('logout-btn')).toBeVisible();

    await page.goto('about:blank');
    await page.goto('/');
    await expect(page).toHaveURL(/\/login$/);

    // 2) Login again, leave to about:blank, and press Back -> automatically logged out
    await loginViaUI(page, { username: user.username, password: user.password });
    await expect(page.getByTestId('header-settings-btn')).toBeVisible();
    await expect(page.getByTestId('logout-btn')).toBeVisible();

    await page.goto('about:blank');
    await page.goBack();
    await expect(page).toHaveURL(/\/login$/);
  });
});
