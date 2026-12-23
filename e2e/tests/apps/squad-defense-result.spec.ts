import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Squad Defense Stage Clear & Fail Screen E2E Spec (app-07)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('renders STAGE CLEAR overlay when all enemies are defeated with surviving allies', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'squad_clear_u',
      name: '디펜스클리어',
      email: 'squad_clear@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/app-07/run', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'init') {
        const res = await route.fetch();
        const json = await res.json();
        json.result.initial_stage.enemies = [
          {
            id: 'e_clear_1',
            tier: 1,
            name: '약한 슬라임',
            x_ratio: 0.5,
            spawn_time: 0.0,
            speed: 120,
            defense: 1,
            hp: 1,
            radius: 20,
            color: '#22c55e',
          },
        ];
        json.result.initial_stage.obstacles = [];
        json.result.initial_stage.items = [];
        await route.fulfill({ response: res, json });
        return;
      }
      await route.continue();
    });

    await page.goto('/apps/app-07');
    await expect(page.getByTestId('squad-start-btn')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('squad-start-btn').click();

    await expect(page.getByTestId('squad-result-overlay')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('squad-result-badge')).toContainText('STAGE CLEAR!');
    await expect(page.getByTestId('squad-ai-next-stage-btn')).toBeVisible();
  });

  test('renders FAIL overlay when squad is wiped out by a trap item', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'squad_fail_u',
      name: '디펜스실패',
      email: 'squad_fail@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await page.route('**/api/ai-apps/app-07/run', async (route) => {
      const body = route.request().postDataJSON();
      if (body?.action === 'init') {
        const res = await route.fetch();
        const json = await res.json();
        json.result.initial_stage.scroll_speed = 360;
        json.result.initial_stage.enemies = [
          {
            id: 'e_fail_1',
            tier: 5,
            kind: 'ogre_boss',
            name: '강한 보스',
            defense: 999,
            max_defense: 999,
            radius: 60,
            size_multiplier: 3.0,
            x_ratio: 0.5,
            spawn_time: 0.05,
          },
        ];
        json.result.initial_stage.obstacles = [];
        json.result.initial_stage.items = [
          {
            id: 'i_trap_1',
            type: 'ally_sub',
            x_ratio: 0.5,
            spawn_time: 0.05,
            value: 6,
            ally_delta: -6,
            defense: 0,
            max_defense: 0,
            shootable: false,
            apply_on_contact_only: true,
            label: '-6 아군',
          },
        ];
        await route.fulfill({ response: res, json });
        return;
      }
      await route.continue();
    });

    await page.goto('/apps/app-07');
    await expect(page.getByTestId('squad-start-btn')).toBeVisible({ timeout: 8000 });
    await page.getByTestId('squad-start-btn').click();

    await expect(page.getByTestId('squad-result-overlay')).toBeVisible({ timeout: 15000 });
    await expect(page.getByTestId('squad-result-badge')).toContainText('아군 전멸');
    await expect(page.getByTestId('squad-ai-next-stage-btn')).toBeVisible();
  });
});
