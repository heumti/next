import { test, expect } from '@playwright/test';
import { loginViaUI, registerUserViaApi, registerViaUI, resetTestDb } from '../fixtures/auth.fixture';

test.describe('English name & gender on the account (language study apps)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('sign-up asks for English name and gender; the header shows no missing-profile badge', async ({ page }) => {
    const user = { username: 'eng_name_user', name: '김영희', email: 'younghee@example.com', password: 'Password!123' };

    // English name must be Latin letters: the browser blocks submission of a Korean value
    await page.goto('/register');
    await page.getByTestId('register-name-en').fill('김영희');
    await expect(page.getByTestId('register-name-en')).toHaveJSProperty('validity.patternMismatch', true);

    await registerViaUI(page, { ...user, nameEn: 'Younghee Kim', gender: 'female' });
    await expect(page).toHaveURL(/\/login$/);
    await loginViaUI(page, user);
    await expect(page.getByTestId('header-user-name')).toContainText('김영희');
    await expect(page.getByTestId('header-profile-missing')).toHaveCount(0);

    await page.getByTestId('header-profile-btn').click();
    await expect(page.getByTestId('profile-name-en')).toHaveValue('Younghee Kim');
    await expect(page.getByTestId('profile-gender-female')).toBeChecked();
  });

  test('an older account without them can add English name and gender from 내 정보', async ({ page, request }) => {
    const user = { username: 'old_account', name: '박철수', email: 'cheolsu@example.com', password: 'Password!123' };
    await registerUserViaApi(request, user);
    await loginViaUI(page, user);

    await expect(page.getByTestId('header-profile-missing')).toBeVisible();
    await page.getByTestId('header-profile-btn').click();
    await expect(page.getByTestId('profile-modal')).toBeVisible();
    await page.getByTestId('profile-name-en').fill('Cheolsu Park');
    await page.getByTestId('profile-gender-male').check();
    const [res] = await Promise.all([
      page.waitForResponse((r) => r.url().includes('/api/auth/me') && r.request().method() === 'PATCH'),
      page.getByTestId('profile-save-btn').click(),
    ]);
    expect(res.status()).toBe(200);
    expect(await res.json()).toMatchObject({ name_en: 'Cheolsu Park', gender: 'male' });
    await expect(page.getByTestId('profile-modal')).toHaveCount(0);
    await expect(page.getByTestId('header-profile-missing')).toHaveCount(0);
  });
});
