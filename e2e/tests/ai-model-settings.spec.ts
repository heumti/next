import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Main Page AI API Model Settings', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('user can configure OPENAI API, NVIDIA API, and Custom provider models from main page and persist across reloads', async ({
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

    // Compact AI settings bar is visible right on Main dashboard
    await expect(page.getByTestId('ai-model-settings-bar')).toBeVisible();
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('OPENAI API');

    // Open settings panel
    await page.getByTestId('ai-model-settings-toggle').click();
    await expect(page.getByTestId('ai-model-settings-panel')).toBeVisible();
    await expect(page.getByTestId('ai-provider-openai')).toBeVisible();
    await expect(page.getByTestId('ai-provider-nvidia')).toBeVisible();
    await expect(page.getByTestId('ai-provider-custom')).toBeVisible();

    // 1) Switch to NVIDIA API and choose preset model
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-model-preset-meta/llama-3.3-70b-instruct').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toContainText('NVIDIA API');
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('NVIDIA API');
    await expect(page.getByTestId('active-ai-model-badge')).toHaveText(
      'meta/llama-3.3-70b-instruct'
    );

    // Reload page and confirm NVIDIA setting persisted in SQLite
    await page.reload();
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('NVIDIA API');
    await expect(page.getByTestId('active-ai-model-badge')).toHaveText(
      'meta/llama-3.3-70b-instruct'
    );

    // 2) Switch to Custom provider (사용자 설정) with custom base URL & model name
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-custom').click();
    await page
      .getByTestId('ai-custom-base-url-input')
      .fill('http://localhost:11434/v1');
    await page.getByTestId('ai-model-input').fill('my-local-qwen-14b');
    await page.getByTestId('ai-settings-save-btn').click();

    await expect(page.getByTestId('ai-settings-saved-msg')).toContainText('사용자 설정');
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('사용자 설정');
    await expect(page.getByTestId('active-ai-model-badge')).toHaveText(
      'my-local-qwen-14b'
    );

    // Reload and confirm Custom setting persisted
    await page.reload();
    await expect(page.getByTestId('active-ai-provider-badge')).toHaveText('사용자 설정');
    await expect(page.getByTestId('active-ai-model-badge')).toHaveText(
      'my-local-qwen-14b'
    );
  });
});
