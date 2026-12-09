import os from 'os';
import path from 'path';

import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone Encrypted AI Picture Diary Spec (app-09)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('auto-fills date/weather, blocks save without local dir, encrypts to YYYY/MM with AI illustration & paragraph embeddings, and displays real-time similar diaries on the left', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'diary_e2e_user',
      name: '그림일기유저',
      email: 'diary_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard shows AI 그림일기 on app-09
    const card = page.getByTestId('service-icon-app-09');
    await expect(card).toContainText('AI 그림일기');
    await card.click();
    await expect(page).toHaveURL(/\/apps\/app-09/);
    await expect(page.getByTestId('picture-diary-title')).toHaveText('AI 그림일기');

    // 1) Auto-filled date & weather, OpenAI default embedding model badge, save blocked without local dir
    await expect(page.getByTestId('diary-date-input')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByTestId('diary-weather-input')).not.toHaveValue('');
    await expect(page.getByTestId('diary-embedding-model-badge')).toContainText(
      'text-embedding-3-small'
    );
    await expect(page.getByTestId('diary-no-storage-warning')).toBeVisible();
    await expect(page.getByTestId('diary-save-btn')).toBeDisabled();

    // 2) Configure a local storage directory & encryption password
    const tempVault = path.join(os.tmpdir(), `picture_diary_e2e_${Date.now()}`);
    await page.getByTestId('diary-storage-dir-input').fill(tempVault);
    await page.getByTestId('diary-set-dir-btn').click();
    await expect(page.getByTestId('diary-storage-configured-badge')).toBeVisible();
    await expect(page.getByTestId('diary-save-btn')).toBeEnabled();

    await page.getByTestId('diary-password-input').fill('DiaryVault!2026');

    // 3) Write & save Diary #1 (2 paragraphs) -> generates AI illustration & saves encrypted under YYYY/MM
    await page.getByTestId('diary-title-input').fill('제주 바다와 감귤 라떼');
    await page
      .getByTestId('diary-content-input')
      .fill(
        '오늘 제주도 협재 해변을 따라 천천히 산책하며 파도 소리를 들었다.\n\n바다가 보이는 창가 카페에서 달콤한 감귤 라떼를 마시며 노을을 바라보았다.'
      );
    await page.getByTestId('diary-save-btn').click();

    await expect(page.getByTestId('diary-illustration-img')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('diary-notice-banner')).toContainText('문단 임베딩 2개');

    // 4) Start a new diary and type 2 lines related to 제주 바다 & 감귤 라떼 -> left panel auto-displays Diary #1!
    await page.getByTestId('diary-new-btn').click();
    await page
      .getByTestId('diary-content-input')
      .fill(
        '오랜만에 지난 여행 사진을 꺼내 보았다.\n제주도 협재 해변 파도 소리와 감귤 라떼 향기가 생생하게 떠올랐다.'
      );

    const firstScoreBadge = page.getByTestId('diary-similar-score-0');
    await expect(firstScoreBadge).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('diary-similar-panel')).toContainText('제주 바다와 감귤 라떼');

    // 5) Click the similar diary on the left -> decrypts & displays past diary content + illustration
    await page.locator('[data-testid^="diary-similar-card-"]').first().click();
    await expect(page.getByTestId('diary-past-viewer')).toBeVisible();
    await expect(page.getByTestId('diary-past-content')).toContainText('협재 해변');
    await expect(page.getByTestId('diary-past-image')).toBeVisible();
    await page.getByTestId('diary-close-viewer-btn').click();

    // 6) Click 'Test 일기 작성' -> seeds 5 cosine-similarity test diaries & verifies accurate top match
    await page.getByTestId('diary-seed-test-btn').click();
    await expect(page.getByTestId('diary-notice-banner')).toContainText('Test 일기 5건');
    await expect(page.getByTestId('diary-tab-archive')).toContainText('저장 일기 (6)');

    await page.getByTestId('diary-new-btn').click();
    await page
      .getByTestId('diary-content-input')
      .fill(
        '오늘 갑자기 기침과 오한이 심해서 동네 내과 병원에 갔다.\n의사 선생님께 감기약과 해열제를 처방받고 따뜻한 유자차를 마셨다.'
      );
    await expect(page.locator('[data-testid^="diary-similar-card-"]').first()).toContainText(
      '감기로 병원 방문',
      { timeout: 8000 }
    );
  });
});
