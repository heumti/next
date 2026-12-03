import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// stock-check 단독 스펙: npx playwright test tests/apps/stock-check.spec.ts
// 모킹은 반드시 '**/api/ai-apps/stock-check/**' 로만 한정합니다.
const SLUG = 'stock-check';
const user = {
  username: 'stock_check_e2e',
  name: '주식 정보 30초 체크 E2E',
  email: 'stock_check_e2e@example.com',
  password: 'Password!123',
};

test.describe('주식 정보 30초 체크 (stock-check)', () => {
  test.beforeEach(async ({ page, request }) => {
    resetTestDb();
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });
  });

  test('글을 붙여 넣으면 주장별 등급·근거·위험 신호를 보여 준다 (백엔드 Mock 모드)', async ({ page }) => {
    await page.getByTestId(`service-icon-${SLUG}`).first().click();
    await expect(page).toHaveURL(new RegExp(`/apps/${SLUG}`));
    await expect(page.getByTestId(`app-workspace-${SLUG}`)).toBeVisible();
    // 원칙 2: 매수·매도 비추천 안내가 입력 화면에 항상 보여야 함
    await expect(page.getByTestId(`${SLUG}-disclaimer`)).toContainText('매수·매도를 추천하지 않습니다');

    // 가상의 회사 한빛전자: 2025 매출 5,000억(일치), 영업이익 400억(1000억 주장은 불일치)
    await page
      .getByTestId(`${SLUG}-input`)
      .fill('한빛전자 2025년 매출 5,000억 달성. 한빛전자 영업이익 1000억 돌파. 목표가 10만원 간다. 지금 안 사면 늦습니다');
    await page.getByTestId(`${SLUG}-submit`).click();

    await expect(page.getByTestId(`${SLUG}-result`)).toBeVisible();
    await expect(page.getByTestId(`${SLUG}-stock`)).toHaveText('한빛전자 (900001)');
    await expect(page.getByTestId(`${SLUG}-grade`)).toHaveText(['일치', '불일치', '판단 제외', '확인 불가']);
    await expect(page.getByTestId(`${SLUG}-evidence-link`).first()).toHaveAttribute(
      'href',
      /^https:\/\/dart\.fss\.or\.kr\//
    );
    await expect(page.getByTestId(`${SLUG}-signal`)).toContainText(['과장·사기성 문구']);
  });

  test('서비스 오류는 이 앱 안에서만 격리된다', async ({ page }) => {
    await page.route('**/api/ai-apps/stock-check/**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'injected' }),
      })
    );
    await page.getByTestId(`service-icon-${SLUG}`).first().click();
    await page.getByTestId(`${SLUG}-input`).fill('오류 주입');
    await page.getByTestId(`${SLUG}-submit`).click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
  });
});
