import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';
import { installMockLocalFs, pickMainDataFolder } from '../../fixtures/localFs.fixture';

test.describe('Standalone Encrypted AI Picture Diary Spec (app-09)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('auto-fills date/weather, blocks save without the main-screen data folder, encrypts to YYYY/MM with AI illustration & paragraph embeddings, and displays real-time similar diaries on the left', async ({
    page,
    request,
  }) => {
    // In-memory File System Access API: the main-screen data folder is 'DiaryVault'
    await installMockLocalFs(page, 'DiaryVault');

    const user = {
      username: 'diary_e2e_user',
      name: '그림일기유저',
      email: 'diary_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard shows '전체 서비스' without AI prefix & displays 그림일기 in BOTH 그림 and 일상생활 categories
    await expect(page.getByRole('heading', { name: /전체 서비스/ })).toBeVisible();
    await expect(page.getByTestId('service-category-section-그림')).toContainText('그림일기');
    await expect(page.getByTestId('service-category-section-일상생활')).toContainText('그림일기');
    const card = page.getByTestId('service-icon-app-09');
    await expect(card).toContainText('그림일기');
    await card.click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (await prereqProceed.isVisible({ timeout: 1000 }).catch(() => false)) {
      await prereqProceed.click();
    }
    await expect(page).toHaveURL(/\/apps\/app-09/);
    await expect(page.getByTestId('picture-diary-title')).toHaveText('그림일기');

    // 1) Auto-filled date & weather, OpenAI default embedding model badge, save blocked without local dir
    await expect(page.getByTestId('diary-date-input')).toHaveValue(/^\d{4}-\d{2}-\d{2}$/);
    await expect(page.getByTestId('diary-weather-input')).not.toHaveValue('');
    await expect(page.getByTestId('diary-embedding-model-badge')).toContainText(
      'text-embedding-3-small'
    );
    await expect(page.getByTestId('diary-local-storage-bar')).toContainText('데이터 폴더');
    await expect(page.getByTestId('diary-save-btn')).toBeDisabled();

    // 2) The folder is set on the main screen (sub folders diary/ and bookclub/), then diaries go to <folder>/diary
    await page.getByTestId('diary-local-go-settings-link').click();
    await expect(page).toHaveURL('/');
    await pickMainDataFolder(page, 'DiaryVault');
    await page.getByTestId('service-icon-app-09').click();
    await expect(page.getByTestId('diary-local-storage-bar')).toContainText('DiaryVault/diary');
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
    await expect(page.getByTestId('diary-edit-mode-badge')).toContainText('오늘 일기 수정 모드');
    await expect(page.getByTestId('diary-save-btn')).toContainText('오늘 일기 수정');

    // Files are written by the browser into <folder>/diary/YYYY/MM: encrypted diary + plain embeddings
    const written = await page.evaluate(() => {
      const diary = (window as unknown as Record<string, any>).__VISITOR_LOCAL_FS__.children.diary;
      const year = Object.values(diary.children)[0] as any;
      const month = Object.values(year.children)[0] as any;
      const names = Object.keys(month.children).sort();
      const enc = month.children[names.find((n) => n.endsWith('.diary.enc'))!].content as Uint8Array;
      const emb = month.children[names.find((n) => n.endsWith('.embeddings.json'))!].content as Uint8Array;
      return {
        path: `${year.name}/${month.name}`,
        names,
        magic: new TextDecoder().decode(enc.slice(0, 4)),
        encLeaksText: new TextDecoder().decode(enc).includes('협재'),
        embParagraphs: JSON.parse(new TextDecoder().decode(emb)).paragraph_count,
      };
    });
    expect(written.path).toMatch(/^\d{4}\/\d{2}$/);
    expect(written.names).toHaveLength(2);
    expect(written.magic).toBe('PDR1');
    expect(written.encLeaksText).toBe(false);
    expect(written.embParagraphs).toBe(2);

    // 4) Start a new draft on today's date -> shows 'already written today -> edits existing' notice & searches related diaries on left
    await page.getByTestId('diary-new-btn').click();
    await expect(page.getByTestId('diary-today-exists-banner')).toBeVisible();
    await page
      .getByTestId('diary-content-input')
      .fill(
        '오랜만에 지난 여행 사진을 꺼내 보았다.\n제주도 협재 해변 파도 소리와 감귤 라떼 향기가 생생하게 떠올랐다.'
      );

    const firstScoreBadge = page.getByTestId('diary-similar-score-0');
    await expect(firstScoreBadge).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('diary-similar-panel')).toContainText('제주 바다와 감귤 라떼');

    // 5) Click the similar diary on the left -> opens dedicated full-screen dialog viewer with decrypted content + illustration
    await page.locator('[data-testid^="diary-similar-card-"]').first().click();
    const viewer = page.getByTestId('diary-past-viewer');
    await expect(viewer).toBeVisible();
    await expect(viewer).toHaveAttribute('role', 'dialog');
    await expect(page.getByTestId('diary-past-content')).toContainText('협재 해변');
    await expect(page.getByTestId('diary-past-image')).toBeVisible();
    await page.getByTestId('diary-close-viewer-btn').click();
    await expect(viewer).toHaveCount(0);

    // 6) Saving again on today's date updates today's diary in-place instead of creating a duplicate!
    await page.getByTestId('diary-title-input').fill('제주 바다와 감귤 라떼 (수정본)');
    await page.getByTestId('diary-save-btn').click();
    await expect(page.getByTestId('diary-notice-banner')).toContainText('수정 저장');
    await expect(page.getByTestId('diary-tab-archive')).toContainText('저장 일기 (1)');

    // 7) Click 'Test 일기 작성' -> seeds 5 cosine-similarity test diaries & verifies accurate top match + archive click opens new screen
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

    // Clicking a saved diary in the archive tab also opens the dedicated full-screen viewer
    await page.getByTestId('diary-tab-archive').click();
    await page.locator('[data-testid^="diary-archive-item-"]').first().click();
    await expect(page.getByTestId('diary-past-viewer')).toBeVisible();
    await page.getByTestId('diary-close-viewer-btn').click();

    // 8) Per-diary distinct password isolation: switch password -> previous 6 diaries hidden; save a new diary -> only that diary is visible!
    await page.getByTestId('diary-password-input').fill('SecondSecret!99');
    await page.getByTestId('diary-unlock-btn').click();
    await expect(page.getByTestId('diary-tab-archive')).toContainText('저장 일기 (0)');
    await expect(page.getByTestId('diary-locked-count-banner')).toContainText('6건');

    await page.getByTestId('diary-title-input').fill('두 번째 암호 전용 일기');
    await page
      .getByTestId('diary-content-input')
      .fill('다른 사용자 암호로 암호화한 비밀 메모입니다.\n동일한 암호를 입력한 경우에만 볼 수 있습니다.');
    await page.getByTestId('diary-save-btn').click();
    await expect(page.getByTestId('diary-tab-archive')).toContainText('저장 일기 (1)');
    await expect(page.getByTestId('diary-locked-count-banner')).toContainText('6건');

    // Switch back to the original password -> sees only the original 6 diaries, hiding the 1 second-password diary!
    await page.getByTestId('diary-password-input').fill('DiaryVault!2026');
    await page.getByTestId('diary-unlock-btn').click();
    await expect(page.getByTestId('diary-tab-archive')).toContainText('저장 일기 (6)');
    await expect(page.getByTestId('diary-locked-count-banner')).toContainText('1건');
  });
});
