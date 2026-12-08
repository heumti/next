import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone Aqua Treasure Hunter Game Spec (app-08)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('renders >=20x20 grid, 11 built-in preset stages (3/3/2/3), distinct temp trail water, 3s evaporation gameover, and AI adaptive next-stage generation', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'aqua_e2e_user',
      name: '보물헌터유저',
      email: 'aqua_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard shows 아쿠아 보물 헌터 on app-08 with loaded icon image
    const card = page.getByTestId('service-icon-app-08');
    await expect(card).toContainText('아쿠아 보물 헌터');
    await card.click();
    await expect(page).toHaveURL(/\/apps\/app-08/);
    await expect(page.getByTestId('aqua-quest-title')).toHaveText('아쿠아 보물 헌터');

    // 1) Board is >= 20x20 and shows 11 built-in presets (3 easy, 3 normal, 2 hard, 3 master)
    const board = page.getByTestId('aqua-game-board');
    await expect(board).toBeVisible();
    expect(Number(await board.getAttribute('data-rows'))).toBeGreaterThanOrEqual(20);
    expect(Number(await board.getAttribute('data-cols'))).toBeGreaterThanOrEqual(20);

    await expect(page.getByTestId('aqua-diff-filter-easy')).toContainText('쉬움 (3)');
    await expect(page.getByTestId('aqua-diff-filter-normal')).toContainText('보통 (3)');
    await expect(page.getByTestId('aqua-diff-filter-hard')).toContainText('어려움 (2)');
    await expect(page.getByTestId('aqua-diff-filter-master')).toContainText('최고 (3)');

    // 2) Move from water (2,2) -> (2,3) -> down into empty space (3,3): creates distinct temporary trail water
    await page.getByTestId('aqua-dpad-right').click();
    await page.getByTestId('aqua-dpad-down').click();
    await expect(page.getByTestId('aqua-hud-dry-steps')).toContainText('1 / 10칸');
    await expect(board.locator('[data-tile-type="temp-water"]')).toHaveCount(1);
    await expect(page.getByTestId('aqua-hud-water-timer')).toContainText('초 남음');

    // 3) Staying on temporary water for >3s evaporates water -> Game Over + AI auto-generates next stage!
    await expect(page.getByTestId('aqua-result-overlay')).toBeVisible({ timeout: 6000 });
    await expect(page.getByTestId('aqua-result-outcome')).toHaveText('Game Over');
    await expect(page.getByTestId('aqua-overlay-ai-ready-note')).toBeVisible({ timeout: 5000 });

    // Start the AI auto-generated stage -> AI 생성 tag & >=20x20 board appear
    await page.getByTestId('aqua-ai-next-stage-btn').click();
    await expect(page.getByTestId('aqua-result-overlay')).toHaveCount(0);
    await expect(page.getByTestId('aqua-ai-generated-tag')).toBeVisible();
    await expect(page.getByTestId('aqua-ai-note-banner')).toBeVisible();

    // 4) Switch to Preset Mode (AI 미사용) and load Master Stage 11 (24x24)
    await page.getByTestId('aqua-mode-preset').click();
    await page.getByTestId('aqua-diff-filter-master').click();
    await page.getByTestId('aqua-preset-btn-11').click();
    await expect(page.getByTestId('aqua-stage-badge')).toHaveText('Stage 11');
    await expect(page.getByTestId('aqua-difficulty-badge')).toHaveText('최고 난이도');
    expect(Number(await board.getAttribute('data-rows'))).toBe(24);
    expect(Number(await board.getAttribute('data-cols'))).toBe(24);
  });
});
