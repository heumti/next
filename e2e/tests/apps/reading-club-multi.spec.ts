import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';
import { installMockLocalFs, pickMainDataFolder } from '../../fixtures/localFs.fixture';

test.describe('Reading Club 3+ Participants E2E Spec (app-10)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('supports selecting 3 or more discussion participants and renders group discussion bar', async ({
    page,
    request,
  }) => {
    await installMockLocalFs(page, 'MultiReadingFolder');

    const user = {
      username: 'reading_multi_u',
      name: '그룹독서유저',
      email: 'reading_multi@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.getByTestId('header-settings-btn').click();
    await page.getByTestId('data-directory-toggle').click();
    await pickMainDataFolder(page, 'MultiReadingFolder');
    await page.getByRole('button', { name: '폴더 설정 닫기' }).click();
    await page.getByTestId('service-icon-app-10').click();
    await expect(page).toHaveURL(/\/apps\/app-10/);
    await expect(page.getByTestId('reading-club-title')).toHaveText('독서 토론');

    // Create a book first, open Chapter 1, then select 3 participants
    await page.getByTestId('reading-book-title-input').fill('Group Discussion Test Book');
    await page.getByTestId('reading-create-book-btn').click();
    await expect(page.getByTestId('reading-open-chapter-modal-btn')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('reading-open-chapter-modal-btn').click();
    await expect(page.getByTestId('reading-chapter-modal')).toBeVisible();
    await page.locator('[data-testid^="reading-chapter-btn-"]').first().click();

    await expect(page.getByTestId('reading-participant-count-selector')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('reading-participant-count-3').click();
    await expect(page.getByTestId('reading-participants-bar')).toBeVisible({ timeout: 8000 });

    // Customize discussant personality (preset + custom role label + free text)
    await page.getByTestId('reading-persona-settings-btn').click();
    await expect(page.getByTestId('reading-persona-modal')).toBeVisible();
    await page.getByTestId('reading-persona-preset-ai_1').selectOption('humorous');
    await page.getByTestId('reading-persona-role-ai_1').fill('유쾌한 수다쟁이');
    await page
      .getByTestId('reading-persona-custom-ai_1')
      .fill('가벼운 농담과 재치 있는 비유로 부담 없이 대화한다.');
    await page.getByTestId('reading-persona-save-btn').click();
    await expect(page.getByTestId('reading-persona-modal')).toBeHidden();
    await expect(page.getByTestId('reading-select-participant-ai_1')).toContainText('유쾌한 수다쟁이');

    await expect(page.getByTestId('reading-messages-list')).toBeVisible();

    // Send a discussion message and verify response renders
    await page.getByTestId('reading-message-input').fill('I think the main character felt torn.');
    await page.getByTestId('reading-send-btn').click();
    await expect(page.locator('[data-testid^="reading-partner-avatar-"]').first()).toBeVisible({
      timeout: 8000,
    });
  });
});
