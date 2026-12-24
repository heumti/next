import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone Penguin Land Spec (next-penguin-land)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('opens from dashboard game category, starts stage, controls canvas, and pauses/resumes', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'penguin_e2e_user',
      name: '펭귄유저',
      email: 'penguin_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    const card = page.getByTestId('service-icon-next-penguin-land').first();
    await expect(card).toBeVisible();
    await expect(card).toContainText('펭귄 랜드');
    // Removed service (몬스터 디펜스 / app-07) must not appear on the dashboard
    await expect(page.getByTestId('service-icon-app-07')).toHaveCount(0);
    const cardImg = page.getByTestId('service-card-image-next-penguin-land').first();
    await expect(cardImg).toHaveAttribute('src', '/service-icons/next-penguin-land.svg');
    await expect
      .poll(() => cardImg.evaluate((el) => (el as HTMLImageElement).naturalWidth > 0))
      .toBe(true);
    await card.click();

    await expect(page).toHaveURL(/\/apps\/next-penguin-land/);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId('penguin-land-title')).toContainText('펭귄 랜드');
    await expect(page.getByTestId('penguin-land-canvas')).toBeVisible();
    await expect(page.getByTestId('penguin-land-highscore')).toContainText('최고 점수');

    // Select stage 2 and start game
    await page.getByTestId('penguin-land-stage-2').click();
    await page.getByTestId('penguin-land-start-btn').click();
    await expect(page.getByTestId('penguin-land-pause-btn')).toBeVisible();
    await expect(page.getByTestId('penguin-land-hud-summary')).toContainText('STG 2');

    // Pause and resume
    await page.getByTestId('penguin-land-pause-btn').click();
    await expect(page.getByTestId('penguin-land-pause-btn')).toContainText('계속');
    await page.getByTestId('penguin-land-pause-btn').click();
    await expect(page.getByTestId('penguin-land-pause-btn')).toContainText('일시정지');
  });

  test('renders 8-stage vertical selector, diagonal dig buttons, and handles Q/E/Shift controls', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'penguin_e2e_controls',
      name: '펭귄조작',
      email: 'penguin_controls@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.goto('/apps/next-penguin-land');
    await expect(page.getByTestId('penguin-land-canvas')).toBeVisible();

    // All 8 stage buttons exist in vertical right column
    for (let i = 1; i <= 8; i += 1) {
      await expect(page.getByTestId(`penguin-land-stage-${i}`)).toBeVisible();
    }

    // Start stage 1 and verify diagonal dig buttons are visible & interactive
    await page.getByTestId('penguin-land-stage-1').click();
    await page.getByTestId('penguin-land-start-btn').click();
    const digLeftBtn = page.getByTestId('penguin-land-dig-left-btn');
    const digRightBtn = page.getByTestId('penguin-land-dig-right-btn');
    await expect(digLeftBtn).toBeVisible();
    await expect(digRightBtn).toBeVisible();
    await digLeftBtn.click();
    await digRightBtn.click();

    // Keyboard Q/E and Shift+Arrow pull do not trigger error fallback
    await page.keyboard.press('KeyQ');
    await page.keyboard.press('KeyE');
    await page.keyboard.down('ShiftLeft');
    await page.keyboard.press('ArrowRight');
    await page.keyboard.up('ShiftLeft');
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
  });
});
