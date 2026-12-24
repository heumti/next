import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

const BLOCKED_APPS = [
  { slug: 'app-01', name: '스토리북' },
  { slug: 'app-02', name: '그림해설' },
  { slug: 'app-09', name: '그림일기' },
] as const;

test.describe('Missing API Key Warning & Main Screen Block (app-01, app-02, app-09)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  for (const app of BLOCKED_APPS) {
    test(`${app.name} (${app.slug}) shows missing API Key warning on icon click and returns to Main screen`, async ({
      page,
      request,
    }) => {
      const user = {
        username: `no_key_${app.slug.replace('-', '_')}`,
        name: '키누락유저',
        email: `no_key_${app.slug}@example.com`,
        password: 'Password!123',
      };
      await registerUserViaApi(request, user);

      // Simulate missing API key response from /api/services/readiness
      await page.route('**/api/services/readiness', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            services: {
              [app.slug]: [
                {
                  code: 'missing_openai_key',
                  title: 'OPENAI_API_KEY가 설정되지 않았습니다',
                  detail:
                    'backend/.env 파일에 유효한 OPENAI_API_KEY를 등록하거나 상단 [Model 설정]에서 다른 공급자를 선택해 주세요.',
                  action_hint: 'model_settings',
                },
              ],
            },
          }),
        });
      });

      const readinessDone = page.waitForResponse('**/api/services/readiness');
      await loginViaUI(page, { username: user.username, password: user.password });
      await readinessDone;
      await expect(page).toHaveURL(/\/$/);

      // Click the service icon on Main dashboard
      await page.getByTestId(`service-icon-${app.slug}`).click();

      // Warning modal appears with missing API Key message, and "그래도 열기" is hidden
      const modal = page.getByTestId('service-prereq-modal');
      await expect(modal).toBeVisible();
      await expect(modal).toContainText(app.name);
      await expect(page.getByTestId('prereq-issue-missing_openai_key')).toContainText(
        'OPENAI_API_KEY가 설정되지 않았습니다'
      );
      await expect(page.getByTestId('prereq-proceed-btn')).toHaveCount(0);

      // Clicking "Main 화면으로 돌아가기" closes modal and stays on Main screen
      await expect(page.getByTestId('prereq-close-btn')).toContainText(
        'Main 화면으로 돌아가기'
      );
      await page.getByTestId('prereq-close-btn').click();
      await expect(modal).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
    });
  }

  test('displays API Key 오류 badge next to Model 설정 button in Header when active provider API key is missing', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'header_no_key_user',
      name: '헤더키누락',
      email: 'header_no_key@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    await page.route('**/api/ai-settings/me', async (route) => {
      const response = await route.fetch();
      const body = await response.json();
      body.mock_mode = false;
      body.provider = 'openai';
      body.providers = (body.providers || []).map((p: { id: string }) =>
        p.id === 'openai' ? { ...p, api_key_configured: false } : p
      );
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify(body),
      });
    });

    await loginViaUI(page, { username: user.username, password: user.password });
    await expect(page).toHaveURL(/\/$/);

    const settingsBtn = page.getByTestId('header-settings-btn');
    await expect(settingsBtn).toBeVisible();
    await expect(settingsBtn.getByTestId('header-settings-warning-badge')).toContainText(
      'API Key 오류'
    );
    await settingsBtn.click();
    await expect(page.getByTestId('ai-model-settings-toggle')).toContainText('API Key 오류');
  });

  for (const app of BLOCKED_APPS) {
    test(`${app.name} (${app.slug}) blocks entry and returns to Main when NVIDIA is active and CUSTOM_AI_API_KEY is missing`, async ({
      page,
      request,
    }) => {
      const user = {
        username: `nv_no_custom_${app.slug.replace('-', '_')}`,
        name: '커스텀키누락',
        email: `nv_no_custom_${app.slug}@example.com`,
        password: 'Password!123',
      };
      await registerUserViaApi(request, user);

      await page.route('**/api/services/readiness', async (route) => {
        await route.fulfill({
          status: 200,
          contentType: 'application/json',
          body: JSON.stringify({
            services: {
              [app.slug]: [
                {
                  code: 'missing_custom_api_key',
                  title: 'CUSTOM_AI_API_KEY가 설정되지 않았습니다',
                  detail:
                    '현재 공급자가 NVIDIA로 설정되어 있어 그림 생성·해설 시 Custom 모델 API를 사용합니다. backend/.env에 CUSTOM_AI_API_KEY를 등록하거나 상단 [Model 설정]에서 공급자를 변경해 주세요.',
                  action_hint: 'model_settings',
                },
              ],
            },
          }),
        });
      });

      const readinessDone = page.waitForResponse('**/api/services/readiness');
      await loginViaUI(page, { username: user.username, password: user.password });
      await readinessDone;
      await expect(page).toHaveURL(/\/$/);

      await page.getByTestId(`service-icon-${app.slug}`).click();

      const modal = page.getByTestId('service-prereq-modal');
      await expect(modal).toBeVisible();
      await expect(page.getByTestId('prereq-issue-missing_custom_api_key')).toContainText(
        'CUSTOM_AI_API_KEY가 설정되지 않았습니다'
      );
      await expect(page.getByTestId('prereq-proceed-btn')).toHaveCount(0);
      await expect(page.getByTestId('prereq-close-btn')).toContainText(
        'Main 화면으로 돌아가기'
      );
      await page.getByTestId('prereq-close-btn').click();
      await expect(modal).toHaveCount(0);
      await expect(page).toHaveURL(/\/$/);
    });
  }
});
