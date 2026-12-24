import { test, expect } from '@playwright/test';
import {
  getAdminCredentials,
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('Announcements, Admin-Only Landing & Login Notice Popup', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('admin login lands on /admin with only announcements, users (add/edit/delete), and blocked emails; normal user sees announcement & restriction popup on login', async ({
    page,
    request,
  }) => {
    const adminCreds = getAdminCredentials();
    await loginViaUI(page, adminCreds);
    await expect(page).toHaveURL(/\/admin$/);

    // Header shows only admin nav and logout (no unified Settings/Location)
    await expect(page.getByTestId('admin-nav-btn')).toBeVisible();
    await expect(page.getByTestId('logout-btn')).toBeVisible();
    await expect(page.getByTestId('header-settings-btn')).toHaveCount(0);
    await expect(page.getByTestId('weather-change-location-btn')).toHaveCount(0);

    // Admin adds an active announcement
    await page.getByTestId('announcement-title-input').fill('서비스 점검 공지');
    await page.getByTestId('announcement-content-input').fill('오늘 자정 잠시 점검 예정입니다.');
    await page.getByTestId('announcement-save-btn').click();
    await expect(page.getByText('서비스 점검 공지')).toBeVisible();

    // Admin adds a new user
    await page.getByTestId('admin-user-add-btn').click();
    await page.getByTestId('admin-add-username').fill('new_member');
    await page.getByTestId('admin-add-name').fill('신규회원');
    await page.getByTestId('admin-add-email').fill('new_member@example.com');
    await page.getByTestId('admin-add-password').fill('Password!123');
    await page.getByTestId('admin-add-password-confirm').fill('Password!123');
    await page.getByTestId('admin-add-save-btn').click();
    await expect(page.getByRole('rowheader', { name: 'new_member' })).toBeVisible();

    await page.getByTestId('logout-btn').click();

    // Normal user logs in -> sees BOTH announcement AND restriction (folder unset) in popup
    await registerUserViaApi(request, {
      username: 'notice_viewer',
      name: '공지확인',
      email: 'notice_viewer@example.com',
      password: 'Password!123',
    });
    await loginViaUI(
      page,
      { username: 'notice_viewer', password: 'Password!123' },
      { dismissNotice: false }
    );
    await expect(page).toHaveURL(/\/$/);

    const modal = page.getByTestId('login-notice-modal');
    await expect(modal).toBeVisible();
    await expect(page.getByTestId('login-notice-announcements')).toContainText('서비스 점검 공지');
    await expect(page.getByTestId('login-notice-restrictions')).toContainText('그림일기');
    await expect(page.getByTestId('login-notice-guidance')).toContainText('[폴더 설정]');
    await page.getByTestId('login-notice-close-btn').click();
    await expect(modal).toHaveCount(0);
  });
});
