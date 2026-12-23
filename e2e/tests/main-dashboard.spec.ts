import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Main Dashboard Missing Items E2E Spec', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('renders NEXT brand icon, opens local data directory settings modal, and shows prerequisite warning modal on missing settings', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'main_e2e_user',
      name: '메인유저',
      email: 'main_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    // Intercept readiness API to deterministically test API-key missing warning too
    await page.route('**/api/services/readiness', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          services: {
            'app-18': [
              {
                code: 'missing_api_key',
                title: 'AI API Key가 설정되지 않았습니다',
                detail: '상단 [Model 설정]에서 API Key를 등록해 주세요.',
                action_hint: 'model_settings',
              },
            ],
          },
        }),
      });
    });

    await loginViaUI(page, { username: user.username, password: user.password });

    // 1) NextBrandIcon
    const brandIcon = page.getByRole('img', { name: 'NEXT 로고' });
    await expect(brandIcon).toBeVisible();

    // 2) Settings button -> DataDirectorySettings button & modal
    await page.getByTestId('header-settings-btn').click();
    const folderBtn = page.getByTestId('data-directory-toggle');
    await expect(folderBtn).toBeVisible();
    await folderBtn.click();
    await expect(page.getByTestId('data-directory-settings')).toBeVisible();
    await expect(page.getByTestId('data-directory-status')).toBeVisible();
    await page.getByRole('button', { name: '폴더 설정 닫기' }).click();
    await expect(page.getByTestId('data-directory-settings')).toHaveCount(0);

    // 3) prereqWarning modal on local-folder-required app (app-09)
    await page.getByTestId('service-icon-app-09').click();
    await expect(page.getByTestId('service-prereq-modal')).toBeVisible();
    await page.getByTestId('prereq-close-btn').click();
    await expect(page.getByTestId('service-prereq-modal')).toHaveCount(0);
    await expect(page).toHaveURL('/');

    // 4) prereqWarning modal on API-key missing app (app-18) -> verify issue & proceed
    await page.getByTestId('service-icon-app-18').click();
    await expect(page.getByTestId('service-prereq-modal')).toBeVisible();
    await expect(page.getByTestId('prereq-issue-missing_api_key')).toBeVisible();
    await page.getByTestId('prereq-proceed-btn').click();
    await expect(page).toHaveURL(/\/apps\/app-18/);
  });
});
