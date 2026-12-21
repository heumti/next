import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('EDA Tool App E2E Spec (app-20)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('uploads CSV, verifies auto time_sec, runs Sub Column analysis with filters, AI Python search with EVENT colors, and AI CSV split', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'eda_e2e_user',
      name: '이디에이유저',
      email: 'eda_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('service-category-section-Tools')).toContainText('EDA Tool');
    await page.getByTestId('service-icon-app-20').click();
    await expect(page).toHaveURL(/\/apps\/app-20/);
    await expect(page.getByTestId('eda-tool-app')).toBeVisible();

    const csvContent = [
      'timestamp,ue_context_id,event_id,result,rsrp',
      '2026-12-21 09:00:00.000,UE_OK,RA_001,OK,-85',
      '2026-12-21 09:00:01.000,UE_OK,RA_002,OK,-86',
      '2026-12-21 09:00:02.000,UE_OK,RA_003,OK,-84',
      '2026-12-21 09:00:03.000,UE_OK,RA_004,SUCCESS,-83',
      '2026-12-21 09:00:10.000,UE_MISS,RA_001,OK,-95',
      '2026-12-21 09:00:11.000,UE_MISS,RA_002,OK,-97',
      '2026-12-21 09:00:12.000,UE_MISS,RA_003,OK,-99',
      '2026-12-21 09:00:20.000,UE_FAIL,RA_001,OK,-105',
      '2026-12-21 09:00:21.000,UE_FAIL,RA_002,OK,-107',
      '2026-12-21 09:00:22.000,UE_FAIL,RA_003,OK,-108',
      '2026-12-21 09:00:23.000,UE_FAIL,RA_004,FAIL,-110',
    ].join('\n');

    // Upload CSV using the hidden file input
    await page.locator('input[type="file"][accept*=".csv"]').setInputFiles({
      name: 'ra_test.csv',
      mimeType: 'text/csv',
      buffer: Buffer.from(csvContent, 'utf-8'),
    });

    // Verify auto Time Column detection bar & time_sec preview
    await expect(page.getByTestId('eda-time-config-bar')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('eda-time-config-bar')).toContainText('time_sec');

    // 1) Statistics tab: select main column, element, sub column, value column -> Analysis
    await page.getByTestId('eda-tab-analysis').click();
    await page.getByTestId('eda-main-column-select').selectOption('ue_context_id');
    await expect(page.getByTestId('eda-element-select')).toContainText('UE_FAIL', {
      timeout: 8000,
    });
    await page.getByTestId('eda-element-select').selectOption('UE_FAIL');
    await page.getByTestId('eda-sub-column-select').selectOption('event_id');
    await page.getByTestId('eda-value-column-select').selectOption('rsrp');
    await page.getByTestId('eda-analyze-btn').click();

    await expect(page.getByTestId('eda-sub-value-filter-bar')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('eda-filtered-preview')).toBeVisible();
    await expect(page.getByTestId('eda-filtered-preview')).toContainText('UE_FAIL');

    // 2) AI File Analysis & Python Search tab
    await page.getByTestId('eda-tab-ai_search').click();
    await page
      .getByTestId('eda-ai-search-input')
      .fill(
        '동일한 ue_context_id를 가지고, event_id가 RA_001, RA_002, RA_003 이후에 RA_004가 보이지 않거나 RA_004에 result가 FAIL인 경우 관련 로그를 모두 보여줘'
      );
    await page.getByTestId('eda-ai-search-btn').click();

    await expect(page.getByTestId('eda-python-search-result')).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId('eda-python-search-result')).toContainText('UE_MISS');
    await expect(page.getByTestId('eda-python-search-result')).toContainText('UE_FAIL');
    await expect(page.getByTestId('eda-search-color-column-select')).toHaveValue('event_id');

    // 3) AI CSV Split tab
    await page.getByTestId('eda-tab-split').click();
    await page.getByTestId('eda-split-criteria-input').fill('ue_context_id 컬럼 기준으로 분리');
    await page.getByTestId('eda-ai-split-btn').click();
    await expect(page.getByText('AI 분리 설명:')).toBeVisible({ timeout: 10000 });
  });
});
