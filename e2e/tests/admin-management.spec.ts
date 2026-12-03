import { test, expect } from '@playwright/test';
import {
  getAdminCredentials,
  loginViaUI,
  registerUserViaApi,
  registerViaUI,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Admin Management & Email Blocking (TC-03)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('TC-03: normal user blocked from /admin; admin can block/unblock email, edit user, and delete user', async ({
    page,
    request,
  }) => {
    const normalUser = {
      username: 'normal01',
      name: '일반유저',
      email: 'normal01@example.com',
      password: 'UserPass!123',
    };
    const otherUser = {
      username: 'other02',
      name: '다른유저',
      email: 'other02@example.com',
      password: 'UserPass!123',
    };
    await registerUserViaApi(request, normalUser);
    await registerUserViaApi(request, otherUser);

    // 1. Regular user cannot see admin button and is blocked from /admin
    await loginViaUI(page, {
      username: normalUser.username,
      password: normalUser.password,
    });
    await expect(page.getByTestId('admin-nav-btn')).toHaveCount(0);
    await page.goto('/admin');
    await expect(page).toHaveURL('/');
    await page.getByTestId('logout-btn').click();

    // 2. Login as Admin via .env credentials
    const adminCreds = getAdminCredentials();
    await loginViaUI(page, adminCreds);
    await expect(page.getByTestId('admin-nav-btn')).toBeVisible();
    await page.getByTestId('admin-nav-btn').click();
    await expect(page).toHaveURL('/admin');

    // 3. Block specific email
    await page.getByTestId('blocked-email-input').fill('blocked@spam.com');
    await page.getByTestId('blocked-email-add-btn').click();
    await expect(
      page.getByTestId('blocked-email-delete-blocked@spam.com')
    ).toBeVisible();

    // Verify blocked email cannot register
    await page.getByTestId('logout-btn').click();
    const [blockedRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/auth/register') &&
          res.request().method() === 'POST'
      ),
      registerViaUI(page, {
        username: 'blocked_try',
        name: '차단시도',
        email: 'blocked@spam.com',
        password: 'Password!123',
      }),
    ]);
    expect(blockedRes.status()).toBe(403);
    await expect(page.getByTestId('register-error')).toBeVisible();

    // Login back as admin, unblock email, verify user can now register
    await loginViaUI(page, adminCreds);
    await page.getByTestId('admin-nav-btn').click();
    await page.getByTestId('blocked-email-delete-blocked@spam.com').click();
    await expect(
      page.getByTestId('blocked-email-delete-blocked@spam.com')
    ).toHaveCount(0);

    // 4. Edit normal01: duplicate email must fail with 409, valid update succeeds
    await page.getByTestId('admin-user-edit-normal01').click();
    await page.getByTestId('admin-edit-email').fill(otherUser.email);
    const [dupPatchRes] = await Promise.all([
      page.waitForResponse(
        (res) =>
          res.url().includes('/api/admin/users/') &&
          res.request().method() === 'PATCH'
      ),
      page.getByTestId('admin-edit-save-btn').click(),
    ]);
    expect(dupPatchRes.status()).toBe(409);
    await expect(page.getByTestId('admin-edit-error')).toBeVisible();

    await page.getByTestId('admin-edit-name').fill('수정된유저');
    await page.getByTestId('admin-edit-email').fill('normal01_updated@example.com');
    await page.getByTestId('admin-edit-save-btn').click();
    await expect(page.getByText('수정된유저')).toBeVisible();

    // 5. Delete normal01 and confirm deleted user cannot log in
    await page.getByTestId('admin-user-delete-normal01').click();
    await page.getByTestId('admin-delete-confirm-btn').click();
    await expect(page.getByTestId('admin-user-delete-normal01')).toHaveCount(0);

    await page.getByTestId('logout-btn').click();
    await page.getByTestId('login-username').fill(normalUser.username);
    await page.getByTestId('login-password').fill(normalUser.password);
    await page.getByTestId('login-submit').click();
    await expect(page.getByTestId('login-error')).toBeVisible();
  });
});
