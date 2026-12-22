import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// BuddyTrip 반려동물 동반 여행 (next-buddytrip) 단독 스펙
// - 대시보드 '일상생활' 아이콘 → /apps/next-buddytrip 진입
// - 처음 화면에서 우리 아이 이름 · 크기 저장 → 홈 인사말
// - 공공데이터 키가 없는 테스트 서버에서는 예시 장소 8곳이 나와요
// - 찜 → 장소 상세 → 다녀왔어요 → 코스에 담기 → 준비물 체크 → 기록(메모) → 새로고침해도 그대로
// 지도(cdnjs · OpenStreetMap)는 막아서 외부로 나가지 않게 해요.

test.describe('Standalone BuddyTrip Spec (next-buddytrip)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('onboarding, like, visit, course checklist and memo are saved to the account', async ({ page, request, context }) => {
    test.setTimeout(90_000);
    await page.route(/cdnjs\.cloudflare\.com|tile\.openstreetmap\.org|visitkorea\.or\.kr/, (route) => route.abort());
    await context.grantPermissions(['geolocation']);
    await context.setGeolocation({ latitude: 37.8, longitude: 128.9 }); // 강릉 근처
    page.on('dialog', (dialog) => dialog.accept());

    const user = {
      username: 'buddytrip_e2e_user',
      name: '버디유저',
      email: 'buddytrip_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    const card = page.getByTestId('service-icon-next-buddytrip');
    await expect(card).toContainText('BuddyTrip');
    const cardImg = page.getByTestId('service-card-image-next-buddytrip');
    await expect(cardImg).toHaveAttribute('src', '/service-icons/next-buddytrip.svg');
    await card.click();
    const prereqProceed = page.getByTestId('prereq-proceed-btn');
    if (await prereqProceed.isVisible({ timeout: 1000 }).catch(() => false)) {
      await prereqProceed.click();
    }
    await expect(page).toHaveURL(/\/apps\/next-buddytrip/);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);

    // 처음 화면 → 이름 · 크기
    await expect(page.getByTestId('buddytrip-onboard')).toBeVisible();
    await page.getByTestId('buddytrip-name').fill('코코');
    await page.getByRole('button', { name: '대형견' }).click();
    await page.getByTestId('buddytrip-start').click();
    await expect(page.getByTestId('buddytrip-title')).toContainText('BuddyTrip');
    await expect(page.getByTestId('buddytrip-greet')).toContainText('코코랑');
    await expect(page.getByTestId('buddytrip-sample-note')).toBeVisible();

    // 내 주변 (예시 장소, 강릉에서 가장 가까운 곳이 먼저)
    const first = page.getByTestId('buddytrip-near').getByTestId('buddytrip-card').first();
    await expect(first).toContainText('경포 바닷가 산책로');
    await first.getByTestId('buddytrip-like').click();
    await expect(first.getByTestId('buddytrip-like')).toHaveText('♥');

    // 장소 상세 → 다녀왔어요 → 새 코스에 담기
    await first.click();
    await expect(page.getByTestId('buddytrip-place-title')).toContainText('경포 바닷가 산책로');
    await page.getByTestId('buddytrip-visit-btn').click();
    await expect(page.getByTestId('buddytrip-visit-btn')).toContainText('다녀옴');
    await page.getByTestId('buddytrip-course-btn').click();
    await page.getByTestId('buddytrip-course-new').click();
    await expect(page.getByTestId('buddytrip-toast')).toContainText('담았어요');

    // 코스 → 준비물 체크
    await page.getByTestId('buddytrip-tab-course').click();
    await expect(page.getByTestId('buddytrip-stop')).toHaveCount(1);
    await page.getByTestId('buddytrip-check-item').first().click();
    await expect(page.getByTestId('buddytrip-check-count')).toContainText('5개 중 1개');

    // 기록 → 메모
    await page.getByTestId('buddytrip-tab-record').click();
    await expect(page.getByTestId('buddytrip-record-name')).toContainText('코코의 여행 기록');
    await page.getByTestId('buddytrip-memo-btn').click();
    await page.getByTestId('buddytrip-memo-input').fill('코코가 신나게 뛰었어요');
    await page.getByTestId('buddytrip-memo-save').click();
    await expect(page.getByTestId('buddytrip-memo-text')).toHaveText('코코가 신나게 뛰었어요');

    // 새로고침해도 계정에 저장되어 있어요
    await page.reload();
    await expect(page.getByTestId('buddytrip-onboard')).toHaveCount(0);
    await page.getByTestId('buddytrip-tab-record').click();
    await expect(page.getByTestId('buddytrip-stat-visit')).toHaveText('1');
    await expect(page.getByTestId('buddytrip-stat-like')).toHaveText('1');
    await expect(page.getByTestId('buddytrip-memo-text')).toHaveText('코코가 신나게 뛰었어요');
    await page.getByTestId('buddytrip-tab-course').click();
    await expect(page.getByTestId('buddytrip-check-count')).toContainText('5개 중 1개');

    // 프로필에서 이름 바꾸기
    await page.getByTestId('buddytrip-tab-profile').click();
    await page.getByTestId('buddytrip-name').fill('몽이');
    await page.getByTestId('buddytrip-start').click();
    await page.getByTestId('buddytrip-tab-home').click();
    await expect(page.getByTestId('buddytrip-greet')).toContainText('몽이랑');
  });
});
