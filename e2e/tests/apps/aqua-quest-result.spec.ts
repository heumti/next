import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Aqua Quest Stage Clear & Fail Screen E2E Spec (app-08)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('renders STAGE CLEAR outcome screen when all prey are collected', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'aqua_clear_u',
      name: '개구리클리어',
      email: 'aqua_clear@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/app-08/run', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'init') {
        const res = await route.fetch();
        const json = await res.json();
        const st = json.result.initial_stage;
        const rows = st.rows;
        const cols = st.cols;
        const grid = Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) =>
            r === 0 || r === rows - 1 || c === 0 || c === cols - 1 ? '#' : 'W'
          )
        );
        st.grid = grid;
        st.player_start = { r: 5, c: 5 };
        st.treasures = [{ r: 5, c: 6 }];
        st.enemies = [];
        await route.fulfill({ response: res, json });
        return;
      }
      await route.continue();
    });

    await page.goto('/apps/app-08');
    await expect(page.getByTestId('aqua-start-btn')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('aqua-start-btn').click();
    await page.getByTestId('aqua-dpad-right').click();

    await expect(page.getByTestId('aqua-result-outcome')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('aqua-result-outcome')).toContainText(/클리어|CLEAR/i);
    await expect(page.getByTestId('aqua-ai-next-stage-btn')).toBeVisible();
  });

  test('renders FAIL (GAME OVER) outcome screen when temporary water evaporates', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'aqua_fail_u',
      name: '개구리실패',
      email: 'aqua_fail@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/app-08/run', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'init') {
        const res = await route.fetch();
        const json = await res.json();
        const st = json.result.initial_stage;
        const rows = st.rows;
        const cols = st.cols;
        const grid = Array.from({ length: rows }, (_, r) =>
          Array.from({ length: cols }, (_, c) =>
            r === 0 || r === rows - 1 || c === 0 || c === cols - 1 ? '#' : '.'
          )
        );
        grid[5][5] = 'W';
        st.grid = grid;
        st.player_start = { r: 5, c: 5 };
        st.treasures = [{ r: 10, c: 10 }];
        st.enemies = [];
        st.trail_duration_ms = 1000;
        await route.fulfill({ response: res, json });
        return;
      }
      await route.continue();
    });

    await page.goto('/apps/app-08');
    await expect(page.getByTestId('aqua-start-btn')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('aqua-start-btn').click();
    await page.getByTestId('aqua-dpad-right').click();

    await expect(page.getByTestId('aqua-result-outcome')).toBeVisible({ timeout: 8000 });
    await expect(page.getByTestId('aqua-result-outcome')).toContainText(/게임오버|GAME OVER|실패/i);
    await expect(page.getByTestId('aqua-overlay-retry-btn')).toBeVisible();
  });
});
