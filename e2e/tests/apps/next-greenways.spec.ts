import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// GreenWays 둘레길·자전거길 (next-greenways) 단독 스펙
// - 대시보드 '일상생활' 아이콘 → /apps/next-greenways 진입
// - 공공데이터 키가 없는 테스트 서버에서는 예시 둘레길 5개 + CSV 자전거길이 나와요
// - 길 상세 → 완주했어요 → 나의 기록, 종주 목표 등록 → 완주
// 지도(cdnjs · OpenStreetMap)는 막아서 외부로 나가지 않게 해요.

test.describe('Standalone GreenWays Spec (next-greenways)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('lists routes, saves a finished route and a jongju goal', async ({ page, request }) => {
    test.setTimeout(90_000);
    await page.route(/cdnjs\.cloudflare\.com|tile\.openstreetmap\.org|visitkorea\.or\.kr/, (route) => route.abort());

    const user = {
      username: 'greenways_e2e_user',
      name: '그린유저',
      email: 'greenways_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    const card = page.getByTestId('service-icon-next-greenways');
    await expect(card).toContainText('GreenWays');
    const cardImg = page.getByTestId('service-card-image-next-greenways');
    await expect(cardImg).toHaveAttribute('src', '/service-icons/next-greenways.svg');
    await card.click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (await prereqProceed.isVisible({ timeout: 1000 }).catch(() => false)) {
      await prereqProceed.click();
    }
    await expect(page).toHaveURL(/\/apps\/next-greenways/);

    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId('greenways-title')).toContainText('GreenWays');
    await expect(page.getByTestId('greenways-count')).toHaveText('5개');

    // 자전거길 (CSV)
    await page.getByRole('button', { name: '자전거길' }).first().click();
    await expect(page.getByTestId('greenways-card').first()).toBeVisible();

    // 둘레길 상세 → 완주
    await page.getByRole('button', { name: '둘레길' }).first().click();
    await page.getByTestId('greenways-card').first().click();
    await expect(page.getByTestId('greenways-detail-title')).toBeVisible();
    await page.getByTestId('greenways-done-btn').click();
    await expect(page.getByTestId('greenways-done-btn')).toContainText('완주했어요 ·');

    await page.getByTestId('greenways-tab-record').click();
    await expect(page.getByTestId('greenways-record-list')).toBeVisible();

    // 종주: 목표 등록 → 완주
    await page.getByTestId('greenways-tab-jongju').click();
    const ara = page.getByTestId('greenways-jj-b-ara');
    await ara.getByRole('button', { name: '＋ 목표 등록' }).click();
    await ara.getByRole('button', { name: '완주했어요' }).click();
    await expect(ara).toContainText('완주');
    await expect(page.getByTestId('greenways-jongju-pct')).toContainText('1');
  });
});
