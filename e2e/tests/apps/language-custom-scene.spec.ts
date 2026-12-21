import { test, expect } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

const LANG_APPS = [
  { slug: 'app-11', title: '영어 공부', customLocation: '뉴욕 브런치 카페', customSituation: '글루텐 프리 메뉴 주문하기' },
  { slug: 'app-13', title: '프랑스어 공부', customLocation: '파리 몽마르트 카페', customSituation: '야외 테라스 자리 요청하기' },
  { slug: 'app-14', title: '일본어 공부', customLocation: '교토 전통 찻집', customSituation: '말차 디저트 추천받기' },
  { slug: 'app-15', title: '스페인어 공부', customLocation: '바르셀로나 타파스 바', customSituation: '현지 인기 메뉴 주문하기' },
];

test.describe('Language Study Custom Scene Image Generation E2E Spec', () => {
  test.beforeEach(() => {
    resetTestDb();
  });

  for (const app of LANG_APPS) {
    test(`${app.title} (${app.slug}) generates and displays AI image for custom user-defined scene`, async ({
      page,
      request,
    }) => {
      const user = {
        username: `cscene_${app.slug.replace('-', '')}`,
        name: '장면생성유저',
        email: `cscene_${app.slug.replace('-', '')}@example.com`,
        password: 'Password!123',
      };
      await registerUserViaApi(request, user);
      await loginViaUI(page, { username: user.username, password: user.password });

      await page.goto(`/apps/${app.slug}`);
      await expect(page.getByTestId('english-study-title')).toHaveText(app.title);

      // Intercept generate_scene_image call to verify request fires
      const sceneImgReq = page.waitForRequest(
        (req) =>
          req.url().includes(`/api/ai-apps/${app.slug}/run`) &&
          req.method() === 'POST' &&
          req.postDataJSON()?.action === 'generate_scene_image'
      );

      // Select custom location & enter custom situation
      await page.getByTestId('english-location-custom').click();
      await page.getByTestId('english-custom-location-input').fill(app.customLocation);
      await page.getByTestId('english-custom-situation-input').fill(app.customSituation);
      await page.getByTestId('english-add-custom-situation-btn').click();
      await page.getByTestId('english-start-chat-btn').click();

      await expect(page.getByTestId('english-chat-view')).toBeVisible({ timeout: 8000 });
      await expect(page.getByTestId('english-active-location')).toContainText(app.customLocation);
      await expect(page.getByTestId('english-active-situation')).toContainText(app.customSituation);

      // Ensure backend generate_scene_image action was invoked
      const req = await sceneImgReq;
      expect(req.postDataJSON()?.action).toBe('generate_scene_image');

      // Verify AI scene badge & image element are displayed and loaded
      await expect(page.getByTestId('english-scene-ai-badge')).toBeVisible({ timeout: 10000 });
      const img = page.getByTestId('english-scene-image');
      await expect(img).toBeVisible();
      await expect
        .poll(() =>
          img.evaluate((el) => {
            const i = el as HTMLImageElement;
            return i.complete && i.naturalWidth > 0;
          })
        )
        .toBe(true);
    });
  }
});
