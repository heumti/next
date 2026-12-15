import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// Pickit 취향 월드컵 (next-pickit) 단독 스펙
// - 대시보드 '게임' 카테고리 아이콘 → /apps/next-pickit 진입
// - 32강을 끝까지 고르면 결과 화면 + 내 기록 자동 저장
// - 키보드 고르기 / 되돌리기, 기록 삭제
// AI 호출이 없는 서비스라 네트워크 모킹이 필요 없어요.

test.describe('Standalone Pickit Taste Worldcup Spec (next-pickit)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('plays a 32-round cup, saves the result to my records, and deletes it', async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = {
      username: 'pickit_e2e_user',
      name: '픽잇유저',
      email: 'pickit_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // 대시보드 아이콘 (SVG 이미지가 실제로 열려요)
    const card = page.getByTestId('service-icon-next-pickit');
    await expect(card).toContainText('Pickit 취향 월드컵');
    const cardImg = page.getByTestId('service-card-image-next-pickit');
    await expect(cardImg).toHaveAttribute('src', '/service-icons/next-pickit.svg');
    await expect
      .poll(() => cardImg.evaluate((el) => (el as HTMLImageElement).naturalWidth > 0))
      .toBe(true);
    await card.click();
    await expect(page).toHaveURL(/\/apps\/next-pickit/);

    // 홈: 에러 화면 없이 주제 4개 + 빈 기록
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId('pickit-title')).toHaveText('Pickit');
    for (const key of ['food', 'movie', 'book', 'travel']) {
      await expect(page.getByTestId(`pickit-topic-${key}`)).toBeVisible();
    }
    await expect(page.getByTestId('pickit-history')).toContainText('아직 기록이 없어요');

    // 영화 월드컵 시작
    await page.getByTestId('pickit-topic-movie').click();
    await expect(page.getByTestId('pickit-start-btn')).toHaveText('영화 월드컵 시작하기');
    await page.getByTestId('pickit-start-btn').click();
    await expect(page.getByTestId('pickit-match')).toBeVisible();
    await expect(page.getByTestId('pickit-round')).toContainText('32강');
    await expect(page.getByTestId('pickit-round')).toContainText('1/16');

    // 키보드로 고르고(←) Backspace 로 되돌리기
    await page.keyboard.press('ArrowLeft');
    await expect(page.getByTestId('pickit-round')).toContainText('2/16');
    await page.getByTestId('pickit-undo-btn').click();
    await expect(page.getByTestId('pickit-round')).toContainText('1/16');

    // 31번 고르기 → 결과
    for (let i = 0; i < 31; i += 1) {
      await page.getByTestId(i % 2 ? 'pickit-side-b' : 'pickit-side-a').click();
      if (i < 30) {
        await expect(page.getByTestId('pickit-match')).toBeVisible();
        await page.waitForTimeout(420);
      }
    }
    await expect(page.getByTestId('pickit-result')).toBeVisible();
    const winner = (await page.getByTestId('pickit-winner-name').innerText()).trim();
    expect(winner.length).toBeGreaterThan(0);
    await expect(page.getByTestId('pickit-type-name')).toContainText('나는');
    await expect(page.getByTestId('pickit-save-status')).toHaveText('✓ 내 기록에 저장했어요');

    // 다시 하기 → 홈에 방금 결과가 기록돼 있어요
    await page.getByTestId('pickit-retry-btn').click();
    const items = page.getByTestId('pickit-history-item');
    await expect(items).toHaveCount(1);
    await expect(items.first()).toContainText(winner);
    await expect(page.getByTestId('pickit-stats')).toContainText('전체 1번');

    // 기록 지우기
    await page.getByTestId('pickit-history-delete').first().click();
    await expect(items).toHaveCount(0);
    await expect(page.getByTestId('pickit-history')).toContainText('아직 기록이 없어요');
  });
});
