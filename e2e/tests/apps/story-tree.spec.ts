import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone AI Story Tree Builder Spec', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('full story tree workflow: .txt upload, split/merge, tree expand, keep, modify, branch, delete, compile', async ({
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

    // Enter Story Tree service via AI Service 01 (app-01) icon on dashboard
    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await expect(page.getByTestId('story-tree-app')).toBeVisible();
    await expect(page.getByTestId('connection-timer')).toBeVisible();

    // 1) Upload .txt file draft
    const txtContent = [
      '안개 낀 새벽, 서연은 오래된 기차역 플랫폼에서 발신자 없는 편지를 주웠다.',
      '편지 안에는 오늘 밤 자정에 출발하는 마지막 열차를 타라는 짧은 문장이 적혀 있었다.',
      '시계가 자정을 가리키자 폐쇄된 3번 승강장에 은빛 증기기관차가 소리 없이 들어왔다.',
    ].join('\n\n');

    await page.getByTestId('story-file-input').setInputFiles({
      name: 'midnight-train.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from(txtContent, 'utf-8'),
    });
    await expect(page.getByTestId('story-title-input')).toHaveValue('midnight-train');

    // Split text into segments and test merge adjustment before creating tree
    await page.getByTestId('story-split-btn').click();
    await expect(page.getByTestId('story-segments-preview')).toBeVisible();
    await expect(page.locator('[data-testid^="story-segment-item-"]')).toHaveCount(3);

    // Merge 3rd segment into 2nd -> 2 segments remaining, then split 2nd back -> 3 segments
    await page.getByTestId('segment-merge-btn-2').click();
    await expect(page.locator('[data-testid^="story-segment-item-"]')).toHaveCount(2);
    await page.getByTestId('segment-split-btn-1').click();
    await expect(page.locator('[data-testid^="story-segment-item-"]')).toHaveCount(3);

    // 2) Create tree + 1st batch AI expansion (3 roots + 3 expanded children = 6 nodes)
    await page.getByTestId('story-create-and-expand-btn').click();
    await page.getByTestId('view-mode-tree').click();
    await expect(page.getByTestId('story-tree-view')).toBeVisible();
    const treeNodes = page.getByTestId('story-tree-view').locator('[data-testid^="story-node-"]');
    await expect(treeNodes).toHaveCount(6);

    // 3) Select first expanded node and mark Keep (유지 확정)
    const expandedNodes = page
      .getByTestId('story-tree-view')
      .locator('[data-testid^="story-node-"][data-action-type="확장"]');
    await expandedNodes.first().click();
    await page.getByTestId('action-keep-btn').click();
    await expect(page.getByTestId('selected-node-status')).toHaveText('유지 확정');

    // 4) Expand selected node into deeper child node (6 -> 7 nodes)
    await page.getByTestId('expand-prompt-input').fill('기차 기적 소리와 차가운 안개 묘사');
    await page.getByTestId('action-expand-btn').click();
    await expect(treeNodes).toHaveCount(7);
    await expect(page.getByTestId('story-lineage-breadcrumb')).toContainText('[원본]');
    await expect(page.getByTestId('story-lineage-breadcrumb')).toContainText('[확장]');

    // 5) Modify current node (AI rewrite -> action_type = 변경)
    await page.getByTestId('tab-modify').click();
    await page.getByTestId('modify-mode-ai').click();
    await page.getByTestId('modify-ai-prompt').fill('몽환적이고 서정적인 분위기');
    await page.getByTestId('action-modify-submit-btn').click();
    await expect(page.getByTestId('selected-node-story-text')).toContainText('몽환적이고 서정적인 분위기');

    // 6) Modify & Expand (변경 후 확장 -> 7 -> 8 nodes)
    await page.getByTestId('tab-modify-expand').click();
    await page
      .getByTestId('modify-expand-prompt-input')
      .fill('반전: 차장이 서연의 어린 시절 친구였다');
    await page.getByTestId('action-modify-expand-btn').click();
    await expect(treeNodes).toHaveCount(8);
    await expect(page.getByTestId('selected-node-prompt')).toContainText('어린 시절 친구');

    // Keep this branched node too so compiled story includes it
    await page.getByTestId('action-keep-btn').click();
    await expect(page.getByTestId('selected-node-status')).toHaveText('유지 확정');

    // 7) Compile & Preview modal
    await page.getByTestId('story-compile-btn').click();
    await expect(page.getByTestId('story-export-modal')).toBeVisible();
    await page.getByTestId('compile-mode-prefer_kept').click();
    await expect(page.getByTestId('story-compiled-text')).toContainText('어린 시절 친구');
    await expect(page.getByTestId('story-download-txt-btn')).toBeEnabled();
    await page.getByTestId('story-export-close-btn').click();

    // 8) Delete current leaf node (8 -> 7 nodes)
    await page.getByTestId('action-delete-btn').click();
    await expect(treeNodes).toHaveCount(7);
  });

  test('recursive sentence-by-sentence expansion loop from expanded node', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'loop_e2e_user',
      name: '반복확장유저',
      email: 'loop_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await expect(page.getByTestId('story-draft-step')).toBeVisible();

    // Create 1-root story
    await page.getByTestId('story-title-input').fill('반복 문장 확장');
    await page
      .getByTestId('story-source-textarea')
      .fill('민수는 안개 낀 부두 끝에서 낡은 나침반을 꺼냈다.');
    await page.getByTestId('story-split-btn').click();
    await page.getByTestId('story-create-tree-btn').click();
    await page.getByTestId('view-mode-tree').click();

    const treeView = page.getByTestId('story-tree-view');
    await expect(treeView.locator('[data-testid^="story-node-"]')).toHaveCount(1);

    // Round 1: Expand root with auto-split into sentences enabled
    await page.getByTestId('expand-auto-split-checkbox').check();
    await page.getByTestId('action-expand-btn').click();

    // Should now have: 1 원본 + 1 확장 + N(>=2) 문장 분리 nodes
    const sentenceNodes = treeView.locator(
      '[data-testid^="story-node-"][data-action-type="문장 분리"]'
    );
    await expect(sentenceNodes.first()).toBeVisible();
    const sentCount1 = await sentenceNodes.count();
    expect(sentCount1).toBeGreaterThanOrEqual(2);

    // Active node is automatically the 1st split sentence -> expand it (Round 2)
    await page.getByTestId('expand-auto-split-checkbox').uncheck();
    await page.getByTestId('expand-prompt-input').fill('바닷바람과 녹슨 쇠 냄새');
    await page.getByTestId('action-expand-btn').click();
    await expect(page.getByTestId('selected-node-prompt')).toContainText('바닷바람과 녹슨 쇠 냄새');

    // Round 3: On that expanded sentence node, click "문장 분리 + 일괄 재확장"
    await expect(page.getByTestId('sentence-loop-bar')).toBeVisible();
    await page.getByTestId('action-split-and-expand-btn').click();

    // Wait for deeper sentence-split nodes to be rendered
    await expect
      .poll(async () => sentenceNodes.count(), { timeout: 10000 })
      .toBeGreaterThan(sentCount1);

    // Lineage breadcrumb now shows multi-level recursive sentence expansion
    const breadcrumb = page.getByTestId('story-lineage-breadcrumb');
    await expect(breadcrumb).toContainText('[원본]');
    await expect(breadcrumb).toContainText('[문장 분리]');
    await expect(breadcrumb).toContainText('[확장]');
  });

  test('left-right 1:1 expansion blocks duplicate/unexpandable sentences and commits choices into left base document', async ({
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
      '차가운 비가 내리는 밤, 지훈은 오래된 시계탑 문을 밀었다.',
      '차가운 비가 내리는 밤, 지훈은 오래된 시계탑 문을 밀었다!',
      '어?',
      '시계탑 내부에서는 거대한 톱니바퀴가 거꾸로 돌고 있었다.',
    ].join('\n');

    await page.getByTestId('story-title-input').fill('거꾸로 도는 시계탑');
    await page.getByTestId('story-source-textarea').fill(draft);
    await page.getByTestId('story-split-btn').click();
    await page.getByTestId('story-create-tree-btn').click();

    // Default view is Left-Right 1:1 editor
    await expect(page.getByTestId('story-side-by-side-editor')).toBeVisible();

    // Request Round 1 expansion
    await page.getByTestId('request-round-expand-btn').click();
    await expect(page.getByTestId('round-expand-summary')).toBeVisible();

    // Verify Left column sits to the left of Right column on desktop
    const leftBox = await page.getByTestId('left-sentence-0').boundingBox();
    const rightBox = await page.getByTestId('right-item-0').boundingBox();
    expect(leftBox).not.toBeNull();
    expect(rightBox).not.toBeNull();
    expect(leftBox!.x).toBeLessThan(rightBox!.x);

    // Item 0: expanded, Item 1: skipped (duplicate), Item 2: skipped (too short), Item 3: expanded
    await expect(page.getByTestId('right-item-0')).toHaveAttribute('data-expansion-status', 'expanded');
    await expect(page.getByTestId('right-item-1')).toHaveAttribute('data-expansion-status', 'skipped');
    await expect(page.getByTestId('choice-expand-1')).toBeDisabled();
    await expect(page.getByTestId('right-item-2')).toHaveAttribute('data-expansion-status', 'skipped');
    await expect(page.getByTestId('right-item-3')).toHaveAttribute('data-expansion-status', 'expanded');

    // Choose: Item 0 = use_expanded (default), Item 1 = delete duplicate, Item 2 = keep_original, Item 3 = modify manually
    await page.getByTestId('choice-delete-1').click();
    await page.getByTestId('choice-modify-3').click();
    await page
      .getByTestId('inline-modify-textarea-3')
      .fill('시계탑 천장 아래 황금 톱니바퀴가 천천히 역회전하고 있었다.');
    await page.getByTestId('inline-modify-save-3').click();
    await expect(page.getByTestId('modified-text-3')).toContainText('황금 톱니바퀴');

    // Commit Round 1 -> replaces LEFT base document content
    await page.getByTestId('commit-round-btn').click();
    await expect(page.getByTestId('round-commit-banner')).toBeVisible();
    await expect(page.getByTestId('side-by-side-rows')).toContainText('황금 톱니바퀴');

    // Request Round 2 -> previously expanded sentence #0 is now skipped (blocked) while new sentences expand!
    await page.getByTestId('request-round-expand-btn').click();
    await expect(page.getByTestId('right-item-0')).toHaveAttribute('data-expansion-status', 'skipped');
    await expect(page.getByTestId('skip-reason-0')).toContainText('이미 사용');
  });

  test('users can attach project-wide and per-sentence related reference info during expansion', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'ref_e2e_user',
      name: '참고정보유저',
      email: 'ref_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    const draft = [
      '안개가 짙게 깔린 부두에서 유진은 낡은 회중시계를 꺼냈다.',
      '멀리서 마지막 여객선의 기적 소리가 울려 퍼졌다.',
    ].join('\n');

    await page.getByTestId('story-title-input').fill('안개 부두의 회중시계');
    await page.getByTestId('story-source-textarea').fill(draft);
    await page.getByTestId('story-split-btn').click();
    await page.getByTestId('story-create-tree-btn').click();

    await expect(page.getByTestId('story-reference-panel')).toBeVisible();

    // 1) Open reference panel & add a project-wide character/item setting
    await page.getByTestId('story-reference-toggle').click();
    await page.getByTestId('ref-category-select').selectOption('인물 설정');
    await page.getByTestId('ref-title-input').fill('유진의 회중시계');
    await page
      .getByTestId('ref-content-textarea')
      .fill('실종된 아버지가 남긴 은빛 회중시계로 자정에 멈춰 있다.');
    await page.getByTestId('ref-add-btn').click();

    await expect(page.getByTestId('story-reference-count')).toContainText('반영 중 1 / 전체 1건');
    await expect(page.getByTestId('ref-item-0')).toContainText('유진의 회중시계');

    // 2) Add round-level extra context and expand sentences
    await page
      .getByTestId('round-extra-context-input')
      .fill('1920년대 개항장 항구의 습한 바닷바람');
    await page.getByTestId('request-round-expand-btn').click();

    await expect(page.getByTestId('expanded-text-0')).toContainText('은빛 회중시계');
    await expect(page.getByTestId('expanded-text-0')).toContainText('1920년대 개항장');

    // 3) Re-expand sentence 0 with sentence-specific related info
    await page.getByTestId('choice-reexpand-0').click();
    await page
      .getByTestId('inline-reexpand-context-0')
      .fill('시계 뒷면에 암호 숫자가 새겨져 있음');
    await page.getByTestId('inline-reexpand-submit-0').click();
    await expect(page.getByTestId('expanded-text-0')).toContainText('암호 숫자');

    // 4) Toggle reference off and delete it
    await page.getByTestId('ref-toggle-0').click();
    await expect(page.getByTestId('ref-toggle-0')).not.toBeChecked();
    await expect(page.getByTestId('story-reference-count')).toContainText('반영 중 0 / 전체 1건');
    await page.getByTestId('ref-delete-0').click();
    await expect(page.getByTestId('story-reference-count')).toContainText('반영 중 0 / 전체 0건');
  });

  test('users can attach per-sentence notes before and after expansion on left cards', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'note_e2e_user',
      name: '비고유저',
      email: 'note_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    const draft = '작은 상자가 있다.\n창밖에는 비가 내리고 있었다.';
    await page.getByTestId('story-title-input').fill('장난감 상자 이야기');
    await page.getByTestId('story-source-textarea').fill(draft);
    await page.getByTestId('story-split-btn').click();
    await page.getByTestId('story-create-tree-btn').click();

    await expect(page.getByTestId('story-side-by-side-editor')).toBeVisible();

    // Enter per-sentence note directly under sentence #0 before expanding
    await page
      .getByTestId('sentence-note-0')
      .fill('해당 상자는 장난감 상자이고 크기가 크다');
    await page.getByTestId('request-round-expand-btn').click();

    // Sentence #0 reflects its note; sentence #1 is NOT polluted by sentence #0's note
    await expect(page.getByTestId('expanded-text-0')).toContainText('장난감 상자');
    await expect(page.getByTestId('expanded-text-0')).toContainText('크기가 크다');
    await expect(page.getByTestId('expanded-text-1')).not.toContainText('장난감 상자');

    // Note persists in the active round left card and can be edited to re-expand immediately
    await expect(page.getByTestId('round-item-note-0')).toHaveValue(
      '해당 상자는 장난감 상자이고 크기가 크다'
    );
    await page
      .getByTestId('round-item-note-0')
      .fill('빨간 리본이 묶인 대형 나무 장난감 상자');
    await page.getByTestId('round-item-note-reexpand-0').click();
    await expect(page.getByTestId('expanded-text-0')).toContainText('빨간 리본');
  });

  test('auto 3-stage expansion removes duplicates, draws provider-specific illustration, and renders distinct stage colors below image', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'auto3_e2e_user',
      name: '자동3단계유저',
      email: 'auto3_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);

    // Fill draft (with an intentional duplicate sentence) + location, time, related info
    await page.getByTestId('story-title-input').fill('영도 부두의 장난감 상자');
    await page
      .getByTestId('story-source-textarea')
      .fill('작은 상자가 있다.\n작은 상자가 있다!\n창밖에는 비가 내리고 있었다.');
    await page.getByTestId('draft-location-input').fill('부산 영도 안개 낀 부두');
    await page.getByTestId('draft-time-input').fill('비가 쏟아지는 깊은 자정');
    await page
      .getByTestId('draft-related-info-textarea')
      .fill('해당 상자는 장난감 상자이고 크기가 크다');

    // One-click 3-stage auto expansion + illustration generation
    await page.getByTestId('story-quick-auto-expand-btn').click();
    await expect(page.getByTestId('auto-story-stage-view')).toBeVisible();

    // 1) Illustration sits ABOVE color-coded story text & uses GPT-Image-2.6 Flare for OpenAI
    const imgEl = page.getByTestId('auto-story-image');
    await expect(imgEl).toBeVisible();
    await expect(imgEl).toHaveAttribute('src', /^data:image\/svg\+xml;base64,/);
    await expect(page.getByTestId('auto-story-image-model')).toContainText(
      'OPENAI · GPT-Image-2.6 Flare'
    );
    await expect(page.getByTestId('auto-story-dedup-badge')).toContainText(/[1-9]\d*건 제거됨/);
    const enPromptEl = page.getByTestId('auto-story-english-prompt');
    await expect(enPromptEl).toBeVisible();
    const enPromptText = await enPromptEl.locator('.font-mono').innerText();
    expect(enPromptText.toLowerCase()).toContain('toy box');
    expect(/[가-힣]/.test(enPromptText)).toBe(false);

    const imgBox = await imgEl.boundingBox();
    const textBox = await page.getByTestId('auto-story-colored-text').boundingBox();
    expect(imgBox).not.toBeNull();
    expect(textBox).not.toBeNull();
    expect(imgBox!.y).toBeLessThan(textBox!.y);

    // 2) Verify all 4 stages (0, 1, 2, 3) exist and have 4 distinct text colors
    const stageColors: string[] = [];
    for (const stageNum of [0, 1, 2, 3]) {
      const sent = page
        .locator(`[data-testid="staged-story-flow"] [data-stage="${stageNum}"]`)
        .first();
      await expect(sent).toBeVisible();
      const color = await sent.evaluate((el) => getComputedStyle(el).color);
      stageColors.push(color);
    }
    expect(new Set(stageColors).size).toBe(4);

    // 3) Switch AI provider to NVIDIA API on Main Page -> regenerating image switches to Qwen-Image
    await page.getByTestId('back-to-dashboard-btn').click();
    await expect(page).toHaveURL(/\/$/);
    await page.getByTestId('ai-model-settings-toggle').click();
    await page.getByTestId('ai-provider-nvidia').click();
    await page.getByTestId('ai-settings-save-btn').click();
    await expect(page.getByTestId('ai-settings-saved-msg')).toBeVisible();

    await page.getByTestId('service-icon-app-01').click();
    await expect(page).toHaveURL(/\/apps\/app-01/);
    await page.getByTestId('view-mode-auto-story').click();
    await page.getByTestId('auto-regenerate-image-btn').click();
    await expect(page.getByTestId('auto-story-image-model')).toContainText(
      'NVIDIA · Qwen-Image'
    );
  });
});
