import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';
import { installMockLocalFs, pickMainDataFolder } from '../fixtures/localFs.fixture';

const FAIL_CASES = [
  { slug: 'app-01', name: '스토리북', action: 'create_project' },
  { slug: 'app-02', name: '그림해설', action: 'explain_image' },
  { slug: 'app-05', name: '스케줄러', action: 'create_from_memo' },
  { slug: 'app-07', name: '몬스터 디펜스', action: 'generate_next_stage' },
  { slug: 'app-08', name: '초원의 개구리', action: 'generate_next_stage' },
  { slug: 'app-09', name: '그림일기', action: 'prepare_diary' },
  { slug: 'app-10', name: '독서토론', action: 'generate_outline' },
  { slug: 'app-11', name: '영어공부', action: 'generate_situations' },
  { slug: 'app-13', name: '프랑스어공부', action: 'generate_situations' },
  { slug: 'app-14', name: '일본어공부', action: 'generate_situations' },
  { slug: 'app-15', name: '스페인어공부', action: 'generate_situations' },
];

test.describe('Model API Failure Alert E2E Spec (11 Services)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  for (const tc of FAIL_CASES) {
    test(`${tc.name} (${tc.slug}) displays alert with exact failure reason when Model API fails`, async ({
      page,
      request,
    }) => {
      const needsLocalFs = tc.slug === 'app-09' || tc.slug === 'app-10';
      if (needsLocalFs) {
        await installMockLocalFs(page, 'FailAlertTestFolder');
      }

      const user = {
        username: `fail_${tc.slug.replace('-', '')}_u`,
        name: '실패점검유저',
        email: `fail_${tc.slug.replace('-', '')}@example.com`,
        password: 'Password!123',
      };
      await registerUserViaApi(request, user);
      await loginViaUI(page, { username: user.username, password: user.password });

      const failReason = `AI 서비스(${tc.slug}) 모델 호출 실패 [RateLimitError]: Quota exceeded for ${tc.slug}`;
      await page.route(`**/api/ai-apps/${tc.slug}/run`, async (route) => {
        const body = route.request().postDataJSON();
        if (body?.action === tc.action) {
          await route.fulfill({
            status: 502,
            contentType: 'application/json',
            body: JSON.stringify({ detail: failReason }),
          });
          return;
        }
        await route.continue();
      });

      if (needsLocalFs) {
        await page.getByTestId('header-settings-btn').click();
        await page.getByTestId('data-directory-toggle').click();
        await pickMainDataFolder(page, 'FailAlertTestFolder');
        await page.getByRole('button', { name: '폴더 설정 닫기' }).click();
        await page.getByTestId(`service-icon-${tc.slug}`).click();
        await expect(page).toHaveURL(new RegExp(`/apps/${tc.slug}`), { timeout: 10000 });
      } else {
        await page.goto(`/apps/${tc.slug}`);
      }

      // Trigger the target Model API action for each service
      if (tc.slug === 'app-01') {
        await page.getByRole('button', { name: /샘플/ }).click();
        await page.getByTestId('story-quick-auto-expand-btn').click();
      } else if (tc.slug === 'app-02') {
        await page.locator('[data-testid^="masterpiece-card-"]').first().click();
        await page.getByTestId('art-explain-btn').click();
      } else if (tc.slug === 'app-05') {
        await page.getByTestId('scheduler-memo-input').fill('내일 오전 10시 회의');
        await page.getByTestId('scheduler-analyze-btn').click();
      } else if (tc.slug === 'app-07') {
        await expect(page.getByTestId('squad-sidebar-ai-gen-btn')).toBeVisible({ timeout: 8000 });
        await page.getByTestId('squad-sidebar-ai-gen-btn').click();
        await page.getByTestId('squad-ai-confirm-gen-btn').click();
      } else if (tc.slug === 'app-08') {
        const aiBtn = page.getByRole('button', { name: 'AI 다음 스테이지' });
        await expect(aiBtn).toBeVisible({ timeout: 8000 });
        await aiBtn.click();
        await expect(page.getByTestId('aqua-ai-confirm-gen-btn')).toBeVisible({ timeout: 8000 });
        await page.getByTestId('aqua-ai-confirm-gen-btn').click();
      } else if (tc.slug === 'app-09') {
        await page.getByTestId('diary-password-input').fill('1234');
        await page.getByTestId('diary-title-input').fill('테스트 일기');
        await page.getByTestId('diary-content-input').fill('오늘 날씨가 맑았다.');
        await page.getByTestId('diary-save-btn').click();
      } else if (tc.slug === 'app-10') {
        await page.getByTestId('reading-book-title-input').fill('어린 왕자');
        await page.getByTestId('reading-create-book-btn').click();
      } else {
        // Language study apps (app-11, app-13, app-14, app-15)
        await page.getByTestId('english-location-restaurant').click();
        await page.getByTestId('english-generate-situations-btn').click();
      }

      // Assert global AiErrorAlert displays exact slug, HTTP 502, and failure reason
      const alert = page.getByTestId('ai-error-alert');
      await expect(alert).toBeVisible({ timeout: 8000 });
      await expect(alert).toContainText('AI 모델 호출 실패');
      await expect(alert).toContainText(tc.slug);
      await expect(alert).toContainText('HTTP 502');
      await expect(page.getByTestId('ai-error-alert-reason')).toContainText(`Quota exceeded for ${tc.slug}`);

      // Dismiss cleanly
      await page.getByTestId('ai-error-alert-close').click();
      await expect(alert).toHaveCount(0);
    });
  }
});
