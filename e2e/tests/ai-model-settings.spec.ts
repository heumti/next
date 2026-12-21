import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Header AI Model Settings & Per-Service Multi-Model Config', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('Model 설정 button sits next to Logout in top header, supports global & per-service multi-model settings, and persists across reloads', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'model_cfg_user',
      name: '모델설정유저',
      email: 'model_cfg@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // "Model 설정" button is placed in the top <header> right next to "로그아웃"
    const header = page.locator('header');
    const modelBtn = header.getByTestId('ai-model-settings-toggle');
    const logoutBtn = header.getByTestId('logout-btn');
    await expect(modelBtn).toBeVisible();
    await expect(modelBtn).toContainText('Model 설정');
    await expect(logoutBtn).toBeVisible();
    const modelBox = await modelBtn.boundingBox();
    const logoutBox = await logoutBtn.boundingBox();
    expect(modelBox!.x).toBeLessThan(logoutBox!.x);
    expect(Math.abs(modelBox!.y - logoutBox!.y)).toBeLessThan(12);

    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('OPENAI API');

    // Open Model 설정 modal
    await modelBtn.click();
    await expect(page.getByTestId('ai-model-settings-panel')).toBeVisible();
    await expect(page.getByTestId('ai-provider-openai')).toBeVisible();
    await expect(page.getByTestId('ai-provider-nvidia')).toBeVisible();
    await expect(page.getByTestId('ai-provider-custom')).toBeVisible();

    // Default OpenAI model is gpt-6-luna with gpt-6.1-terra selectable and app-01 image = gpt-image-2.5-flare
    await expect(page.getByTestId('ai-model-input')).toHaveValue('gpt-6-luna');
    await expect(page.getByTestId('ai-model-preset-gpt-6-luna')).toBeVisible();
    await expect(page.getByTestId('ai-model-preset-gpt-6.1-terra')).toBeVisible();
    await expect(page.getByTestId('slot-effective-app-01-image')).toContainText(
      'OPENAI · gpt-image-2.5-flare'
    );

    // 1) Switch global provider to NVIDIA API and choose preset model
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-model-preset-meta/llama-3.3-70b-instruct').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toContainText('NVIDIA API');
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('NVIDIA API');
    await page.getByTestId('ai-settings-close-btn').click();

    // Reload page and confirm persisted
    await page.reload();
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('NVIDIA API');

    // 2) Configure per-service multi-model settings for app-01 (2 independent models!) and app-02
    await page.getByTestId('ai-model-settings-toggle').click();
    await expect(page.getByTestId('per-service-models-section')).toBeVisible();
    await expect(page.getByTestId('service-slot-app-01-text')).toBeVisible();
    await expect(page.getByTestId('service-slot-app-01-image')).toBeVisible();
    await expect(page.getByTestId('service-slot-app-02-vision')).toBeVisible();
    await expect(page.getByTestId('service-slot-app-02-text')).toBeVisible();

    // Set app-01 text model = custom / solar-open-100b, image model = openai / gpt-image-2.5-flare
    await page.getByTestId('slot-provider-app-01-text').selectOption('custom');
    await page.getByTestId('slot-model-app-01-text').fill('solar-open-100b');
    await page.getByTestId('slot-provider-app-01-image').selectOption('openai');
    await page.getByTestId('slot-model-app-01-image').fill('gpt-image-2.5-flare');

    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();
    await expect(page.getByTestId('slot-effective-app-01-text')).toContainText(
      'CUSTOM · solar-open-100b'
    );
    await expect(page.getByTestId('slot-effective-app-01-image')).toContainText(
      'OPENAI · gpt-image-2.5-flare'
    );
    await page.getByTestId('ai-settings-close-btn').click();

    // Navigate into app-01 and verify Header "Model 설정" modal persists per-service settings!
    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    // Change app-01 image model directly from Header "Model 설정" while INSIDE app-01 -> persists cleanly!
    await page.getByTestId('ai-model-settings-toggle').click();
    await expect(page.getByTestId('slot-effective-app-01-text')).toContainText(
      'CUSTOM · solar-open-100b'
    );
    await expect(page.getByTestId('slot-effective-app-01-image')).toContainText(
      'OPENAI · gpt-image-2.5-flare'
    );
    await page.getByTestId('slot-provider-app-01-image').selectOption('nvidia');
    await page.getByTestId('slot-model-app-01-image').fill('Qwen-Image');
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();
    await expect(page.getByTestId('slot-effective-app-01-image')).toContainText(
      'NVIDIA · Qwen-Image'
    );
    await page.getByTestId('ai-settings-close-btn').click();
  });
});
