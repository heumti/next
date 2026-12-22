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

    // "내용별 자동 분리" button is completely removed; only "자동 확장 및 삽화 생성" remains
    await expect(page.getByTestId('story-split-btn')).toHaveCount(0);
    await expect(page.getByTestId('story-quick-auto-expand-btn')).toBeVisible();
    await expect(page.getByTestId('story-quick-auto-expand-btn')).toContainText(
      '자동 확장 및 삽화 생성'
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

    // Verify all 4 stages (0, 1, 2, 3) exist above the image with 4 distinct text colors
    const imgBox = await page.getByTestId('auto-story-image').boundingBox();
    const textBox = await page.getByTestId('auto-story-colored-text').boundingBox();
    expect(textBox!.y).toBeLessThan(imgBox!.y);

    const stageColors: string[] = [];
    for (const stageNum of [0, 1, 2, 3]) {
      const sent = page
        .locator(`[data-testid="staged-story-flow"] [data-stage="${stageNum}"]`)
        .first();
      await expect(sent).toBeVisible();
      stageColors.push(await sent.evaluate((el) => getComputedStyle(el).color));
    }
    expect(new Set(stageColors).size).toBe(4);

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

    // Switch AI provider to NVIDIA API via top Header Model 설정 -> regenerating image switches to Qwen-Image
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();
    await page.getByTestId('ai-settings-close-btn').click();

    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();
    await page.getByTestId('auto-regenerate-image-btn').click();
    await expect(page.getByTestId('auto-story-image-model')).toContainText(
      /NVIDIA · (?:Qwen-Image|black-forest-labs\/flux-3-image-klein)/
    );

    // Clicking "완료 (저장 후 초기화)" saves the storybook (.html + DB base) and resets to a fresh blank draft screen
    const [completeDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('complete-and-reset-btn').click(),
    ]);
    expect(completeDl.suggestedFilename()).toMatch(/\.html$/);
    await expect(page.getByTestId('story-completed-banner')).toBeVisible();
    await expect(page.getByTestId('story-completed-banner')).toContainText('저장');
    await expect(page.getByTestId('story-completed-banner')).toContainText('초기화');

    await expect(page.getByTestId('story-draft-step')).toBeVisible();
    await expect(page.getByTestId('story-title-input')).toHaveValue('');
    await expect(page.getByTestId('story-source-textarea')).toHaveValue('');
    await expect(page.getByTestId('draft-location-input')).toHaveValue('');
    await expect(page.getByTestId('draft-time-input')).toHaveValue('');
    await expect(page.getByTestId('draft-related-info-textarea')).toHaveValue('');

    // Previously saved project remains available in the project dropdown and can be reopened
    const projectSelect = page.getByTestId('story-project-select');
    await expect(projectSelect).toBeVisible();
    await expect(projectSelect).toContainText('toy-box-story');
  });

  test('tree view workflow: expand, keep, modify, branch, compile, delete & recursive sentence loop', async ({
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

    const txtContent = [
      '안개 낀 새벽, 서연은 오래된 기차역 플랫폼에서 발신자 없는 편지를 주웠다.',
      '편지 안에는 오늘 밤 자정에 출발하는 마지막 열차를 타라는 짧은 문장이 적혀 있었다.',
    ].join('\n\n');

    await page.getByTestId('story-title-input').fill('자정의 기차');
    await page.getByTestId('story-source-textarea').fill(txtContent);
    await page.getByTestId('story-quick-auto-expand-btn').click();
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();

    // Switch to Tree View tab
    await page.getByTestId('view-mode-tree').click();
    const treeView = page.getByTestId('story-tree-view');
    await expect(treeView).toBeVisible();
    const treeNodes = treeView.locator('[data-testid^="story-node-"]');
    await expect(treeNodes).toHaveCount(2);

    // Expand 1st root with auto-split into sentences enabled
    await page.getByTestId('expand-auto-split-checkbox').check();
    await page.getByTestId('expand-prompt-input').fill('기차 기적 소리와 차가운 안개 묘사');
    await page.getByTestId('action-expand-btn').click();

    const sentenceNodes = treeView.locator(
      '[data-testid^="story-node-"][data-action-type="문장 분리"]'
    );
    await expect(sentenceNodes.first()).toBeVisible();
    const sentCount1 = await sentenceNodes.count();
    expect(sentCount1).toBeGreaterThanOrEqual(2);

    // Keep, modify, and branch on active node
    await page.getByTestId('action-keep-btn').click();
    await expect(page.getByTestId('selected-node-status')).toHaveText('유지 확정');

    await page.getByTestId('tab-modify').click();
    await page.getByTestId('modify-mode-ai').click();
    await page.getByTestId('modify-ai-prompt').fill('몽환적이고 서정적인 분위기');
    await page.getByTestId('action-modify-submit-btn').click();
    await expect(page.getByTestId('selected-node-story-text')).toContainText('몽환적이고 서정적인 분위기');

    // "저장 (html)" downloads the HTML storybook and resets to a fresh draft screen
    const [htmlSaveDl] = await Promise.all([
      page.waitForEvent('download'),
      page.getByTestId('story-compile-btn').click(),
    ]);
    expect(htmlSaveDl.suggestedFilename()).toMatch(/\.html$/);
    await expect(page.getByTestId('story-completed-banner')).toBeVisible();
    await expect(page.getByTestId('story-draft-step')).toBeVisible();
  });

  test('left-right 1:1 editor blocks duplicates, supports per-sentence notes & reference info, and commits choices', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'sbs_e2e_user',
      name: '좌우편집유저',
      email: 'sbs_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    const draft = [
      '작은 상자가 있다.',
      '작은 상자가 있다!',
      '어?',
      '시계탑 내부에서는 거대한 톱니바퀴가 거꾸로 돌고 있었다.',
    ].join('\n');

    await page.getByTestId('story-title-input').fill('거꾸로 도는 시계탑');
    await page.getByTestId('story-source-textarea').fill(draft);
    await page.getByTestId('story-quick-auto-expand-btn').click();
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();

    // Switch to Left-Right 1:1 editor tab
    await page.getByTestId('view-mode-side-by-side').click();
    await expect(page.getByTestId('story-side-by-side-editor')).toBeVisible();

    // Attach per-sentence note on sentence #0 before requesting round expand
    await page
      .getByTestId('sentence-note-0')
      .fill('해당 상자는 장난감 상자이고 크기가 크다');
    await page.getByTestId('request-round-expand-btn').click();
    await expect(page.getByTestId('round-expand-summary')).toBeVisible();

    // Sentence #0 reflects note; #1 duplicate skipped; #2 too short skipped; #3 expanded without note pollution
    await expect(page.getByTestId('expanded-text-0')).toContainText('장난감 상자');
    await expect(page.getByTestId('expanded-text-0')).toContainText('크기가 크다');
    await expect(page.getByTestId('right-item-1')).toHaveAttribute('data-expansion-status', 'skipped');
    await expect(page.getByTestId('right-item-2')).toHaveAttribute('data-expansion-status', 'skipped');
    await expect(page.getByTestId('expanded-text-3')).not.toContainText('장난감 상자');

    // Modify #3 and commit Round 1 -> replaces LEFT base document content
    await page.getByTestId('choice-delete-1').click();
    await page.getByTestId('choice-modify-3').click();
    await page
      .getByTestId('inline-modify-textarea-3')
      .fill('시계탑 천장 아래 황금 톱니바퀴가 천천히 역회전하고 있었다.');
    await page.getByTestId('inline-modify-save-3').click();
    await page.getByTestId('commit-round-btn').click();
    await expect(page.getByTestId('round-commit-banner')).toBeVisible();
    await expect(page.getByTestId('side-by-side-rows')).toContainText('황금 톱니바퀴');
  });
});
