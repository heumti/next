import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

test.describe('Standalone AI Smart Memo Scheduler Spec (app-05)', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('analyzes memos via LLM into target time/status/todo, color-codes all 4 statuses, shows click-to-inspect details, and displays date-based tasks', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'scheduler_e2e_user',
      name: '일정관리유저',
      email: 'scheduler_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });

    // Dashboard displays 스마트 일정 스케줄러 on app-05
    await expect(page.getByTestId('service-icon-app-05')).toContainText('스케줄러');
    await page.getByTestId('service-icon-app-05').click();
    await expect(page).toHaveURL(/\/apps\/app-05/);
    await expect(page.getByTestId('scheduler-service-title')).toHaveText('스케줄러');

    const fmtDate = (offsetDays: number) => {
      const d = new Date(Date.now() + 9 * 3600_000 + offsetDays * 86400_000);
      return d.toISOString().slice(0, 10);
    };
    const d1 = fmtDate(2);
    const d2 = fmtDate(3);
    const d3 = fmtDate(5);

    // 1) Add 4 memos across 2 dates to cover 시작예정, 진행중, 시작전, and 완료
    await page
      .getByTestId('scheduler-memo-input')
      .fill(`${d1} 오후 3시 마케팅 킥오프 회의 시작 예정. 발표 자료 사전 공유.`);
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('scheduler-notice-banner')).toContainText(`${d1} 15:00`);
    await expect(page.getByTestId('detail-current-status')).toHaveText('시작예정');

    await page
      .getByTestId('scheduler-memo-input')
      .fill(`${d1} 오후 6시 분기 실적 보고서 작성 중. 팀장님께 검수 요청.`);
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('scheduler-notice-banner')).toContainText(`${d1} 18:00`);
    await expect(page.getByTestId('detail-current-status')).toHaveText('진행중');

    await page
      .getByTestId('scheduler-memo-input')
      .fill(`${d2} 오전 10시 30분 고객사 제안서 초안 정리.`);
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('scheduler-notice-banner')).toContainText(`${d2} 10:30`);
    await expect(page.getByTestId('detail-current-status')).toHaveText('시작전');

    await page
      .getByTestId('scheduler-memo-input')
      .fill(`${d2} 오후 2시 계약서 최종 서명 완료 처리.`);
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('scheduler-notice-banner')).toContainText(`${d2} 14:00`);
    // Mark 4th item as 완료
    await page.getByTestId('detail-status-btn-완료').click();
    await expect(page.getByTestId('detail-current-status')).toHaveText('완료');

    // Add 5th memo with a past deadline -> auto-detected as 지연중 and shown in delayed-items-card
    await page
      .getByTestId('scheduler-memo-input')
      .fill('2026-12-01 오후 2시 마감 서버 보안 점검 보고서 제출.');
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('detail-current-status')).toHaveText('지연중');
    await expect(page.getByTestId('delayed-items-card')).toContainText('서버 보안 점검');
    await expect(page.getByTestId('delayed-items-count')).toHaveText('1건');

    // Add 6th memo closed as 미완료 종료 -> shown in incomplete-closed-items-card
    await page
      .getByTestId('scheduler-memo-input')
      .fill('2026-12-05 오후 4시 파트너 제안 미팅 취소로 미완료 종료.');
    await page.getByTestId('scheduler-analyze-btn').click();
    await expect(page.getByTestId('detail-current-status')).toHaveText('미완료 종료');
    await expect(page.getByTestId('incomplete-closed-items-card')).toContainText('파트너 제안 미팅');
    await expect(page.getByTestId('incomplete-closed-items-count')).toHaveText('1건');

    // 2) Verify all 6 statuses (시작전, 진행중, 시작예정, 지연중, 미완료종료, 완료) have 6 distinct colors in memo list
    const statusBgColors: string[] = [];
    for (const status of ['시작전', '진행중', '시작예정', '지연중', '미완료종료', '완료']) {
      const card = page
        .locator(`[data-testid="memo-list"] [data-status="${status}"]`)
        .first();
      await expect(card).toBeVisible();
      const borderColor = await card.evaluate((el) => getComputedStyle(el).borderLeftColor);
      statusBgColors.push(borderColor);
    }
    expect(new Set(statusBgColors).size).toBe(6);

    // 3) Check date-based tasks on scheduler calendar: click d1 -> shows 2 tasks (15:00 & 18:00)
    await page.getByTestId(`calendar-day-${d1}`).click();
    await expect(page.getByTestId('agenda-selected-date')).toContainText(d1);
    const agendaItems15 = page.locator('[data-testid="scheduler-day-agenda"] [data-testid^="agenda-item-"]');
    await expect(agendaItems15).toHaveCount(2);
    await expect(agendaItems15.nth(0)).toContainText('15:00');
    await expect(agendaItems15.nth(1)).toContainText('18:00');

    // Click first scheduled task on d1 -> shows full analyzed details
    await agendaItems15.nth(0).click();
    await expect(page.getByTestId('detail-target-datetime')).toContainText(`${d1} 15:00`);
    await expect(page.getByTestId('detail-memo-text')).toContainText('마케팅 킥오프 회의');
    await expect(page.getByTestId('detail-analysis-content')).toContainText('목표 시각 분석');

    // Switch calendar to d2 -> shows 2 tasks for d2 (10:30 & 14:00)
    await page.getByTestId(`calendar-day-${d2}`).click();
    await expect(page.getByTestId('agenda-selected-date')).toContainText(d2);
    const agendaItems16 = page.locator('[data-testid="scheduler-day-agenda"] [data-testid^="agenda-item-"]');
    await expect(agendaItems16).toHaveCount(2);
    await expect(agendaItems16.nth(0)).toContainText('10:30');
    await expect(agendaItems16.nth(1)).toContainText('14:00');

    // 4) Edit memo content -> clicking "변경 저장 완료" re-analyzes and moves/updates schedule automatically
    await agendaItems16.nth(0).click();
    await page.getByTestId('detail-edit-memo-btn').click();
    await page
      .getByTestId('detail-memo-textarea')
      .fill(`${d3} 오후 4시 30분 최종 발표 자료 리허설 진행 중. 슬라이드 점검.`);
    await page.getByTestId('detail-save-memo-btn').click();

    await expect(page.getByTestId('scheduler-notice-banner')).toContainText(`${d3} 16:30`);
    await expect(page.getByTestId('detail-target-datetime')).toContainText(`${d3} 16:30`);
    await expect(page.getByTestId('detail-current-status')).toHaveText('진행중');
    await expect(page.getByTestId('detail-memo-text')).toContainText('최종 발표 자료 리허설');
    await expect(page.getByTestId('agenda-selected-date')).toContainText(d3);
    const agendaItems20 = page.locator('[data-testid="scheduler-day-agenda"] [data-testid^="agenda-item-"]');
    await expect(agendaItems20).toHaveCount(1);
    await expect(agendaItems20.first()).toContainText('16:30');
  });
});
