import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  readBackendEnv,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone AI Picture & Masterpiece Docent Spec (app-02)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('displays 10 real famous paintings, explains with provider-specific vision models (OpenAI default / NVIDIA paligemma / Custom qwen3-vl-32b), and supports image upload', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'art_docent_e2e',
      name: '명화감상가',
      email: 'art_docent@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard displays renamed Service 2
    await expect(page.getByTestId('service-icon-app-02')).toContainText('AI 그림·명화 해설 도슨트');
    await page.getByTestId('service-icon-app-02').click();
    await expect(page).toHaveURL(/\/apps\/app-02/);
    await expect(page.getByTestId('art-docent-title')).toHaveText('AI 그림·명화 해설 도슨트');

    // 10 famous paintings gallery renders with real images
    const cards = page.locator('[data-testid^="masterpiece-card-"]');
    await expect(cards).toHaveCount(10);

    // Select Starry Night and verify image loads cleanly
    await page.getByTestId('masterpiece-card-starry-night').click();
    await expect(page.getByTestId('art-selected-title')).toHaveText('별이 빛나는 밤');
    const selectedImg = page.getByTestId('art-selected-image');
    await expect(selectedImg).toBeVisible();
    await expect
      .poll(async () => selectedImg.evaluate((el: HTMLImageElement) => el.naturalWidth))
      .toBeGreaterThan(100);

    // 1) OpenAI default provider -> explains using OpenAI default model from backend/.env
    const expectedOpenAiDefault =
      readBackendEnv().OPENAI_DEFAULT_MODEL || 'gpt-4o-mini';
    await page.getByTestId('art-question-input').fill('소용돌이 밤하늘의 색채 의미는?');
    await page.getByTestId('art-explain-btn').click();
    await expect(page.getByTestId('art-explanation-result')).toBeVisible();
    await expect(page.getByTestId('art-result-model-badge')).toContainText(
      `OPENAI · ${expectedOpenAiDefault}`
    );
    await expect(page.getByTestId('art-explanation-result')).toContainText('별이 빛나는 밤');
    await expect(page.getByTestId('art-explanation-result')).toContainText('소용돌이 밤하늘');

    // Save explanation as .txt
    const [txtDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('art-save-txt-btn').click(),
    ]);
    expect(txtDl.suggestedFilename()).toMatch(/\.txt$/);

    // 2) Switch AI provider to NVIDIA on Dashboard -> uses google/paligemma
    await page.getByTestId('back-to-dashboard-btn').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();

    await page.getByTestId('service-icon-app-02').click();
    await expect(page).toHaveURL(/\/apps\/app-02/);
    await expect(page.getByTestId('art-docent-vision-model')).toContainText(
      'NVIDIA · google/paligemma'
    );
    await page.getByTestId('masterpiece-card-mona-lisa').click();
    await page.getByTestId('art-explain-btn').click();
    await expect(page.getByTestId('art-result-model-badge')).toContainText(
      'NVIDIA · google/paligemma'
    );

    // 3) Switch AI provider to Custom on Dashboard -> uses qwen3-vl-32b
    await page.getByTestId('back-to-dashboard-btn').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-custom').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();

    await page.getByTestId('service-icon-app-02').click();
    await expect(page).toHaveURL(/\/apps\/app-02/);
    await expect(page.getByTestId('art-docent-vision-model')).toContainText(
      'CUSTOM · qwen3-vl-32b'
    );
    await page.getByTestId('masterpiece-card-great-wave').click();
    await page.getByTestId('art-explain-btn').click();
    await expect(page.getByTestId('art-result-model-badge')).toContainText(
      'CUSTOM · qwen3-vl-32b'
    );

    // 4) Upload a custom image and request AI explanation
    const tinyPng = Buffer.from(
      'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAIAAACQd1PeAAAADElEQVR4nGP4z8AAAAMBAQDJ/pLvAAAAAElFTkSuQmCC',
      'base64'
    );
    await page.getByTestId('art-upload-input').setInputFiles({
      name: 'my-sketch.png',
      mimeType: 'image/png',
      buffer: tinyPng,
    });
    await expect(page.getByTestId('art-custom-title-input')).toHaveValue('my-sketch');
    await page.getByTestId('art-explain-btn').click();
    await expect(page.getByTestId('art-explanation-result')).toContainText('my-sketch');
    await expect(page.getByTestId('art-result-model-badge')).toContainText(
      'CUSTOM · qwen3-vl-32b'
    );
  });
});
