import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone AI Storybook Studio Spec (app-01)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('renamed service removes auto-split button, shows progress during AI generation, and saves illustration & story files', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'storybook_save_user',
      name: '스토리북유저',
      email: 'storybook_save@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard displays service "스토리북 스튜디오"
    await expect(page.getByTestId('service-icon-app-01')).toContainText('스토리북');
    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await expect(page.getByTestId('storybook-service-title')).toHaveText('스토리북');

    // "내용별 자동 분리" button is completely removed; only "글 확장 / 삽화 삽입" remains
    await expect(page.getByTestId('story-split-btn')).toHaveCount(0);
    await expect(page.getByTestId('story-quick-auto-expand-btn')).toBeVisible();
    await expect(page.getByTestId('story-quick-auto-expand-btn')).toContainText(
      '글 확장 / 삽화 삽입'
    );

    // Upload .txt draft + fill location/time/related info
    const txtContent = '작은 상자가 있다.\n작은 상자가 있다!\n창밖에는 비가 내리고 있었다.';
    await page.getByTestId('story-file-input').setInputFiles({
      name: 'toy-box-story.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(txtContent, 'utf-8'),
    });
    await expect(page.getByTestId('story-title-input')).toHaveValue('toy-box-story');
    await page.getByTestId('draft-location-input').fill('부산 영도 안개 낀 부두');
    await page.getByTestId('draft-time-input').fill('비가 쏟아지는 깊은 자정');
    await page
      .getByTestId('draft-related-info-textarea')
      .fill('해당 상자는 장난감 상자이고 크기가 크다');

    // Add brief artificial latency on auto_expand_story to deterministically observe the in-progress banner
    let delayedOnce = false;
    await page.route('**/api/ai-apps/app-01/run', async (route) => {
      const postData = route.request().postData() || '';
      if (!delayedOnce && postData.includes('"auto_expand_story"')) {
        delayedOnce = true;
        await new Promise((r) => setTimeout(r, 700));
      }
      await route.continue();
    });

    await page.getByTestId('story-quick-auto-expand-btn').click();

    // Progress indicator appears while AI generation is in progress
    await expect(page.getByTestId('ai-generation-progress')).toBeVisible();
    await expect(page.getByTestId('ai-generation-elapsed')).toContainText('진행 중');

    // Completion -> illustration + color-coded staged story + save bar appear
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();
    await expect(page.getByTestId('ai-generation-progress')).toHaveCount(0);
    await expect(page.getByTestId('auto-story-image')).toBeVisible();
    await expect(page.getByTestId('auto-story-image-model')).toContainText(
      'OPENAI · gpt-image-2.5-flare'
    );
    await expect(page.getByTestId('auto-story-dedup-badge')).toContainText(/[1-9]\d*건 제거됨/);

    const enPromptEl = page.getByTestId('auto-story-english-prompt');
    await expect(enPromptEl).toBeVisible();
    const enPromptText = await enPromptEl.locator('.font-mono').innerText();
    expect(enPromptText.toLowerCase()).toContain('toy box');
    expect(/[가-힣]/.test(enPromptText)).toBe(false);

    // Verify original (0) and expanded (1) stages exist above the image with 2 distinct text colors
    const imgBox = await page.getByTestId('auto-story-image').boundingBox();
    const textBox = await page.getByTestId('auto-story-colored-text').boundingBox();
    expect(textBox!.y).toBeLessThan(imgBox!.y);

    const stageColors: string[] = [];
    for (const stageNum of [0, 1]) {
      const sent = page
        .locator(`[data-testid="staged-story-flow"] [data-stage="${stageNum}"]`)
        .first();
      await expect(sent).toBeVisible();
      stageColors.push(await sent.evaluate((el) => getComputedStyle(el).color));
    }
    expect(new Set(stageColors).size).toBe(2);

    // Verify saving combined HTML storybook (그림+글), image file (그림), and text file (글)
    await expect(page.getByTestId('auto-story-save-bar')).toBeVisible();

    const [htmlDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('save-story-html-btn').click(),
    ]);
    expect(htmlDl.suggestedFilename()).toMatch(/\.html$/);
    await expect(page.getByTestId('auto-save-status')).toContainText('저장되었습니다');

    const [imgDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('save-story-image-btn').click(),
    ]);
    expect(imgDl.suggestedFilename()).toMatch(/\.(svg|png|jpg|webp)$/);

    const [txtDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('save-story-text-btn').click(),
    ]);
    expect(txtDl.suggestedFilename()).toMatch(/\.txt$/);

    // Switch AI provider to NVIDIA API via top Header Model 설정 -> regenerating image routes to Custom Qwen-Image
    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();
    await page.getByTestId('ai-settings-close-btn').click();

    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();
    await page.getByTestId('auto-regenerate-image-btn').click();
    await expect(page.getByTestId('auto-story-image-model')).toContainText(
      'CUSTOM · Qwen-Image'
    );

    // Clicking "글과 그림을 DB에 저장하기" saves to DB and closes/resets to a fresh blank draft screen
    await expect(page.getByTestId('complete-and-reset-btn')).toContainText(
      '글과 그림을 DB에 저장하기'
    );
    await page.getByTestId('complete-and-reset-btn').click();
    await expect(page.getByTestId('story-completed-banner')).toBeVisible();
    await expect(page.getByTestId('story-completed-banner')).toContainText('DB에 저장');
    await expect(page.getByTestId('story-completed-banner')).toContainText('종료');

    await expect(page.getByTestId('story-draft-step')).toBeVisible();
    await expect(page.getByTestId('story-title-input')).toHaveValue('');
    await expect(page.getByTestId('story-source-textarea')).toHaveValue('');
    await expect(page.getByTestId('draft-location-input')).toHaveValue('');
    await expect(page.getByTestId('draft-time-input')).toHaveValue('');
    await expect(page.getByTestId('draft-related-info-textarea')).toHaveValue('');

    // Previously saved project can be viewed via "저장된 내용 보기" modal and reopened
    await page.getByTestId('story-view-saved-btn').click();
    await expect(page.getByTestId('story-saved-modal')).toBeVisible();
    await expect(page.getByTestId('story-saved-modal')).toContainText('toy-box-story');
    await page.locator('[data-testid^="story-saved-open-"]').first().click();
    await expect(page.getByTestId('story-saved-modal')).toBeHidden();
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();

    // Previously saved project also remains available in the project dropdown
    const projectSelect = page.getByTestId('story-project-select');
    await expect(projectSelect).toBeVisible();
    await expect(projectSelect).toContainText('toy-box-story');
  });

  test('simplified single-flow UI: random 3 samples, removed extra expansion tabs/buttons, and top 저장 (html) downloads & resets', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'story_writer',
      name: '스토리작가',
      email: 'story_writer@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    // Removed stage dropdown
    await expect(page.getByTestId('draft-target-stages-select')).toHaveCount(0);

    // Random sample button switches between samples on consecutive clicks
    await page.getByTestId('story-sample-btn').click();
    const firstTitle = await page.getByTestId('story-title-input').inputValue();
    expect(firstTitle.length).toBeGreaterThan(0);
    await page.getByTestId('story-sample-btn').click();
    const secondTitle = await page.getByTestId('story-title-input').inputValue();
    expect(secondTitle).not.toBe(firstTitle);

    await page.getByTestId('story-quick-auto-expand-btn').click();
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();

    // Removed tabs & duplicate action buttons
    await expect(page.getByTestId('view-mode-tree')).toHaveCount(0);
    await expect(page.getByTestId('view-mode-side-by-side')).toHaveCount(0);
    await expect(page.getByTestId('story-new-project-btn')).toHaveCount(0);
    await expect(page.getByTestId('stage-display-flow-btn')).toHaveCount(0);
    await expect(page.getByTestId('stage-display-grouped-btn')).toHaveCount(0);
    await expect(page.getByTestId('auto-apply-to-base-btn')).toHaveCount(0);

    // "저장 (html)" downloads the HTML storybook and resets to a fresh draft screen
    await expect(page.getByTestId('story-compile-btn')).toContainText('저장 (html)');
    const [htmlSaveDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('story-compile-btn').click(),
    ]);
    expect(htmlSaveDl.suggestedFilename()).toMatch(/\.html$/);
    await expect(page.getByTestId('story-completed-banner')).toBeVisible();
    await expect(page.getByTestId('story-draft-step')).toBeVisible();
  });
});
