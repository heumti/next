import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// CareerMate 직업 흥미 검사 (next-careermate) 단독 스펙
// - 대시보드 '역량강화' 아이콘 → /apps/next-careermate 진입
// - 36문항을 끝까지 답하면 결과 화면 + 내 기록 자동 저장
// - 키보드(1~5, Enter)로 답하기, 직업 상세 창, 기록 다시 보기 · 삭제
// AI 호출이 없는 서비스라 네트워크 모킹이 필요 없어요.

test.describe('Standalone CareerMate Spec (next-careermate)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('answers 36 questions, saves the result, reopens and deletes it', async ({ page, request }) => {
    test.setTimeout(90_000);
    const user = {
      username: 'careermate_e2e_user',
      name: '커리어유저',
      email: 'careermate_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    const card = page.getByTestId('service-icon-next-careermate');
    await expect(card).toContainText('CareerMate');
    const cardImg = page.getByTestId('service-card-image-next-careermate');
    await expect(cardImg).toHaveAttribute('src', '/service-icons/next-careermate.svg');
    await card.click();
    await expect(page).toHaveURL(/\/apps\/next-careermate/);

    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId('careermate-title')).toContainText('CareerMate');
    await expect(page.getByTestId('careermate-history')).toContainText('아직 기록이 없어요');

    await page.getByTestId('careermate-start').click();
    await expect(page.getByTestId('careermate-count')).toHaveText('1 / 36');

    // 첫 문항은 버튼으로, 나머지는 키보드로 답해요
    await page.getByTestId('careermate-option-5').click();
    await page.getByTestId('careermate-next').click();
    await expect(page.getByTestId('careermate-count')).toHaveText('2 / 36');
    for (let i = 1; i < 36; i += 1) {
      await page.keyboard.press(String((i % 5) + 1));
      await page.keyboard.press('Enter');
    }

    await expect(page.getByTestId('careermate-type')).toBeVisible();
    await expect(page.getByText('✓ 내 기록에 저장했어요')).toBeVisible();

    // 직업 상세 창
    await page.getByTestId('careermate-jobs').locator('button').first().click();
    await expect(page.getByRole('dialog')).toContainText('나와');
    await page.getByRole('button', { name: '확인' }).click();
    await expect(page.getByRole('dialog')).toHaveCount(0);

    // 처음으로 → 기록 다시 보기 → 삭제
    await page.getByRole('button', { name: '처음으로' }).click();
    const history = page.getByTestId('careermate-history');
    await expect(history).toContainText('모두 1번');
    await history.locator('.cm-rec-open').first().click();
    await expect(page.getByTestId('careermate-type')).toBeVisible();
    await page.getByRole('button', { name: '처음으로' }).click();
    await page.getByRole('button', { name: '기록 지우기' }).click();
    await expect(history).toContainText('아직 기록이 없어요');
  });
});
