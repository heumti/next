import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Formeter App E2E Spec (app-18)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('generates AI transformation prompt from examples, tests it, saves rule, and transforms uploaded file', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'formeter_e2e_user',
      name: '포미터유저',
      email: 'formeter_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('service-category-section-Tools')).toContainText('Formeter');
    await page.getByTestId('service-icon-app-18').click();
    await expect(page).toHaveURL(/\/apps\/app-18/);
    await expect(page.getByTestId('formeter-app')).toBeVisible();
    await expect(page.getByTestId('formeter-service-title')).toContainText('Formeter');

    // Fill before/after examples and generate prompt rule
    await page.getByTestId('formeter-before-input').fill('주홍돈 : 하하하\nTeacher : good');
    await page
      .getByTestId('formeter-after-input')
      .fill('<h1>주홍돈</h1> <div class="text" id="1">하하하</div>\n<h1>Teacher</h1> <div class="text" id="2">good</div>');
    await page.getByTestId('formeter-generate-rule-btn').click();

    await expect(page.getByTestId('formeter-system-prompt')).not.toHaveValue('', {
      timeout: 10000,
    });

    // Test & save rule
    await page.getByTestId('formeter-test-rule-btn').click();
    await expect(page.getByTestId('formeter-sample-preview')).toBeVisible({ timeout: 10000 });

    await page.getByTestId('formeter-rule-name').fill('E2E 대화 HTML 변환');
    await page.getByTestId('formeter-save-rule-btn').click();
    await expect(page.getByTestId('formeter-notice')).toBeVisible({ timeout: 8000 });

    // Upload a text file and run batch conversion
    await page.getByTestId('formeter-file-input').setInputFiles({
      name: 'sample.txt',
      mimeType: 'text/plain',
      buffer: Buffer.from('Alice : hello\nBob : hi there', 'utf-8'),
    });
    await page.getByTestId('formeter-apply-files-btn').click();
    await expect(page.getByTestId('formeter-batch-results')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('formeter-output-content')).toBeVisible();
  });
});
