import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('SSH Terminal App E2E Spec (app-19)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('opens SSH terminal setup, adjusts display settings, and generates AI filter command via modal', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'ssh_e2e_user',
      name: '터미널유저',
      email: 'ssh_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('service-category-section-Tools')).toContainText('SSH 터미널');
    await page.getByTestId('service-icon-app-19').click();
    await expect(page).toHaveURL(/\/apps\/app-19/);
    await expect(page.getByTestId('ssh-terminal-app')).toBeVisible();

    // 1) Setup screen (/apps/app-19): fill connection form fields (no external network call in E2E)
    await page.getByTestId('ssh-host-input').fill('example.invalid');
    await page.getByTestId('ssh-username-input').fill('tester');
    await page.getByTestId('ssh-password-input').fill('dummy-pass');
    await expect(page.getByTestId('ssh-connect-btn')).toBeEnabled();

    // 2) Navigate to dedicated popup terminal view (/apps/app-19?mode=terminal)
    await page.goto('/apps/app-19?mode=terminal');
    await expect(page.getByTestId('ssh-terminal-app')).toBeVisible();

    // Open settings panel and verify font size & height sliders
    await page.getByTestId('ssh-settings-toggle').click();
    await expect(page.getByTestId('ssh-settings-panel')).toBeVisible();
    await expect(page.getByTestId('ssh-font-size-slider')).toBeVisible();
    await expect(page.getByTestId('ssh-term-height-slider')).toBeVisible();

    // Enable Filter mode -> opens AI Filter modal automatically
    await page.getByTestId('ssh-mode-filter').click();
    await expect(page.getByTestId('ssh-filter-modal')).toBeVisible();
    await page
      .getByTestId('ssh-filter-prompt-input')
      .fill('#으로 시작하고, VISUAL 글자가 있는 Line만 출력');
    await page.getByTestId('ssh-filter-ai-generate-btn').click();

    await expect(page.getByTestId('ssh-generated-filter-command')).not.toBeEmpty({
      timeout: 8000,
    });
    await page.getByTestId('ssh-filter-modal-apply-btn').click();
    await expect(page.getByTestId('ssh-filter-modal')).toHaveCount(0);
    await expect(page.getByTestId('ssh-active-filter-badge')).toBeVisible();
  });
});
