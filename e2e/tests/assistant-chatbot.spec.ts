import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../fixtures/auth.fixture';

test.describe('AI Secretary Chatbot on Login', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  test('greets first-time user with weather, news, and "무엇을 도와 드릴까요?" and supports interactive chat', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'sec_e2e_user',
      name: '비서유저',
      email: 'sec_e2e@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    await page.route('**/api/assistant/greeting', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          greeting:
            '안녕하세요, 비서유저님! 처음 방문해 주셔서 진심으로 환영합니다.\n현재 경기도 수원시 날씨는 맑음, 기온 10.5°C입니다.\n오늘 주요 뉴스로는 「AI 혁신 소식」이 올라와 있습니다.\n무엇을 도와 드릴까요?',
          login_status: 'first_login',
          days_since_last_login: null,
          weather_brief: '현재 경기도 수원시 날씨는 맑음, 기온 10.5°C입니다.',
          news_highlights: ['AI 혁신 소식'],
          quick_replies: ['오늘 날씨와 옷차림 추천해줘', '오늘 주요 뉴스 핵심만 요약해줘'],
          provider: 'openai',
          model: 'gpt-4o-mini',
        }),
      });
    });

    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('assistant-chatbot')).toBeVisible();
    await expect(page.getByTestId('assistant-login-status-badge')).toHaveText('첫 방문 환영');
    const greetingEl = page.getByTestId('assistant-greeting-message');
    await expect(greetingEl).toContainText('처음 방문해 주셔서');
    await expect(greetingEl).toContainText('경기도 수원시');
    await expect(greetingEl).toContainText('AI 혁신 소식');
    await expect(greetingEl).toContainText('무엇을 도와 드릴까요?');

    // Interactive chat hits real backend /api/assistant/chat (OPENAI_MOCK_MODE=true)
    await page.getByTestId('assistant-chat-input').fill('어떤 AI 서비스를 이용할 수 있어?');
    await page.getByTestId('assistant-chat-send-btn').click();
    await expect(page.getByTestId('assistant-chat-messages')).toContainText('AI Service 01');
    await expect(page.getByTestId('assistant-chat-messages')).toContainText('스토리 확장');
  });

  test('displays long-absence welcome badge and comment when user returns after several days', async ({
    page,
    request,
  }) => {
    const user = {
      username: 'sec_absent_user',
      name: '오랜만유저',
      email: 'sec_absent@example.com',
      password: 'Password!123',
    };
    await registerUserViaApi(request, user);

    await page.route('**/api/assistant/greeting', async (route) => {
      await route.fulfill({
        status: 200,
        contentType: 'application/json',
        body: JSON.stringify({
          greeting:
            '오랜만입니다, 오랜만유저님! 무려 5일 만에 다시 찾아주셨네요. 그동안 평안하셨나요?\n현재 경기도 수원시 날씨는 구름 조금, 기온 9.0°C입니다.\n오늘 주요 뉴스로는 「주요 경제 동향」 소식이 올라와 있습니다.\n무엇을 도와 드릴까요?',
          login_status: 'long_absence',
          days_since_last_login: 5,
          weather_brief: '현재 경기도 수원시 날씨는 구름 조금, 기온 9.0°C입니다.',
          news_highlights: ['주요 경제 동향'],
          quick_replies: ['오늘 주요 뉴스 핵심만 요약해줘'],
          provider: 'openai',
          model: 'gpt-4o-mini',
        }),
      });
    });

    await loginViaUI(page, { username: user.username, password: user.password });

    await expect(page.getByTestId('assistant-login-status-badge')).toHaveText('5일 만의 재방문');
    const greetingEl = page.getByTestId('assistant-greeting-message');
    await expect(greetingEl).toContainText('5일 만에 다시 찾아주셨네요');
    await expect(greetingEl).toContainText('무엇을 도와 드릴까요?');
  });
});
