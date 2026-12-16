import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { test, expect, type Page } from '@playwright/test';
import {
  loginViaUI,
  registerUserViaApi,
  resetTestDb,
} from '../../fixtures/auth.fixture';

// 이 서비스는 포털 DB와 다른 전용 DB 파일을 씁니다(db.py). 공용 resetTestDb()는 포털 DB만 비우므로,
// 이전 테스트의 연습 기록이 같은 user id로 다시 보이지 않게 여기서 전용 DB도 비웁니다.
function resetServiceDb() {
  const backendDir = path.resolve(__dirname, '../../../backend');
  // 개발 포털은 test_app.db 옆 service_dbs/, 팀 포털은 SERVICE_DB_DIR(test_service_dbs/)에 만듭니다 (db.py 위치 규칙).
  const candidates = [
    path.join(backendDir, 'service_dbs', 'interview_coach.test_app.db'),
    path.join(backendDir, 'test_service_dbs', 'interview_coach.db'),
  ];
  candidates.filter((p) => fs.existsSync(p)).forEach((dbPath) => clearTables(backendDir, dbPath));
}

function clearTables(backendDir: string, dbPath: string) {
  const script = `
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'app!_interview!_coach!_%' ESCAPE '!'").fetchall():
    conn.execute(f'DELETE FROM "{name}"')
conn.commit()
conn.close()
`;
  execFileSync(path.join(backendDir, '.venv', 'Scripts', 'python.exe'), ['-c', script, dbPath], { cwd: backendDir });
}

// interview-coach 단독 스펙: npx playwright test tests/apps/interview-coach.spec.ts
// 모킹은 반드시 '**/api/ai-apps/<서비스 주소>/**' 로만 한정합니다.
// 백엔드는 Mock 모드라 AI를 부르지 않습니다. 출제 순서는 세션마다 섞이므로 특정 질문 내용에 기대지 않습니다.
// SLUG: 포털에 등록된 서비스 주소 (개발 포털 'interview-coach', 팀 포털 'app-04')
// ID: 화면 요소(data-testid) 앞머리. 앱 안에서 정한 값이라 포털과 상관없이 같습니다.
const SLUG = 'interview-coach';
const ID = 'interview-coach';
const user = {
  username: 'interview_coach_e2e',
  name: '기술 면접 모의 코치 E2E',
  email: 'interview_coach_e2e@example.com',
  password: 'Password!123',
};
// 어느 질문의 채점표 키워드에도 걸리지 않는 답 → 0점, 핵심 포인트로 꼬리질문이 나옴
const WEAK_ANSWER = '잘 모르겠지만 경험상 그때그때 상황에 맞게 처리하면 된다고 생각합니다.';

async function openApp(page: Page) {
  await page.getByTestId(`service-icon-${SLUG}`).first().click();
  await expect(page).toHaveURL(new RegExp(`/apps/${SLUG}`));
  await expect(page.getByTestId(`app-workspace-${SLUG}`)).toBeVisible();
}

async function answerWeakly(page: Page) {
  await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
  await page.getByTestId(`${ID}-submit`).click();
  await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
}

test.describe('기술 면접 모의 코치 (interview-coach)', () => {
  test.beforeEach(async ({ page, request }) => {
    resetTestDb();
    resetServiceDb();
    await registerUserViaApi(request, user);
    await loginViaUI(page, { username: user.username, password: user.password });
  });

  test('트랙을 골라 3문항을 풀고 요약과 내 기록을 본다 (백엔드 Mock 모드)', async ({ page }) => {
    await openApp(page);
    // 진입만으로는 API를 부르지 않고 설정 화면이 먼저 보입니다.
    await expect(page.getByTestId(`${ID}-setup`)).toBeVisible();
    await page.getByTestId(`${ID}-track-backend`).click();
    await page.getByTestId(`${ID}-start`).click();
    // 하루 답변 한도(설계서 §14): 시작하면 남은 수가 보이고, 답할 때마다 1씩 줄어듭니다.
    await expect(page.getByTestId(`${ID}-answers-left`)).toHaveText('오늘 남은 답변 30개');

    for (let i = 1; i <= 3; i += 1) {
      await expect(page.getByTestId(`${ID}-progress`)).toContainText(`문항 ${i} / 3`);
      await expect(page.getByTestId(`${ID}-question`)).not.toBeEmpty();
      // 20자 미만이면 제출 버튼이 잠겨 있습니다.
      await page.getByTestId(`${ID}-answer`).fill('짧은 답');
      await expect(page.getByTestId(`${ID}-submit`)).toBeDisabled();
      await answerWeakly(page);
      await expect(page.getByTestId(`${ID}-answers-left`)).toHaveText(`오늘 남은 답변 ${30 - i}개`);
      await expect(page.getByTestId(`${ID}-score`)).toContainText('0');
      await expect(page.getByTestId(`${ID}-grade`)).toHaveText('보완 필요');
      await expect(page.getByTestId(`${ID}-followup-question`)).not.toBeEmpty();
      // 꼬리질문을 마치기 전에는 모범 답안 요지가 보이지 않고, 건너뛰면 보입니다.
      await expect(page.getByTestId(`${ID}-model-answer`)).toHaveCount(0);
      await page.getByTestId(`${ID}-followup-skip`).click();
      await expect(page.getByTestId(`${ID}-model-answer`)).toBeVisible();
      await page.getByTestId(`${ID}-next`).click();
    }

    await expect(page.getByTestId(`${ID}-summary`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-average`)).toContainText('평균 0점');

    await page.getByTestId(`${ID}-open-report`).click();
    await expect(page.getByTestId(`${ID}-report`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-weak-points`).locator('li')).toHaveCount(5);
  });

  test('꼬리질문에 답하면 그 포인트만 다시 채점한다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    // Mock 모드는 실무 상황으로 바꾼 질문을 냅니다. 원래 질문은 채점한 뒤에만 열어 볼 수 있습니다.
    await expect(page.getByTestId(`${ID}-base-question`)).toHaveCount(0);
    await answerWeakly(page);
    await expect(page.getByTestId(`${ID}-base-question`)).toBeVisible();

    await page.getByTestId(`${ID}-followup-answer`).fill('그 부분은 아직 정리하지 못했습니다.');
    await page.getByTestId(`${ID}-followup-submit`).click();
    // 키워드가 없는 답이라 점수는 그대로이고, 결과 문구가 나온 뒤 꼬리질문 입력은 사라집니다.
    await expect(page.getByTestId(`${ID}-improved`)).toContainText('찾지 못했습니다');
    await expect(page.getByTestId(`${ID}-followup`)).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-model-answer`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-next`)).toBeVisible();
  });

  test('채점표 밖 좋은 언급과 틀린 설명을 따로 보여 준다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    // Mock 모드는 '추가로' / '항상 빠릅니다'가 든 문장을 각각 좋은 언급 / 틀린 설명으로 처리합니다.
    await page
      .getByTestId(`${ID}-answer`)
      .fill(`${WEAK_ANSWER} 추가로 사용자 경험도 함께 봐야 합니다. 이 방식은 항상 빠릅니다.`);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-extras`)).toContainText('사용자 경험');
    await expect(page.getByTestId(`${ID}-misconceptions`)).toContainText('항상 빠릅니다');
  });

  test('질문 속 용어를 열어 보면 용어 도움으로 표시되고, 채점 뒤 이 문항의 용어가 보인다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-track-backend`).click();
    await page.getByTestId(`${ID}-count`).selectOption('5');
    await page.getByTestId(`${ID}-start`).click();
    // 출제 순서가 섞이므로, 밑줄 용어가 있는 질문이 나올 때까지 넘깁니다.
    // (백엔드 5문항이 모두 용어 없는 문장일 확률은 0.1% 미만)
    const termButtons = page.getByTestId(`${ID}-question`).locator('button');
    for (let i = 1; i <= 5; i += 1) {
      await expect(page.getByTestId(`${ID}-progress`)).toContainText(`문항 ${i} / 5`);
      if ((await termButtons.count()) > 0) {
        await termButtons.first().click();
        await expect(page.getByTestId(`${ID}-term-detail`)).toBeVisible();
        await answerWeakly(page);
        // 표시만 붙고 점수는 그대로입니다.
        await expect(page.getByTestId(`${ID}-term-help`)).toBeVisible();
        await expect(page.getByTestId(`${ID}-score`)).toContainText('0');
        await expect(page.getByTestId(`${ID}-terms`)).toBeVisible();
        return;
      }
      await answerWeakly(page);
      await expect(page.getByTestId(`${ID}-term-help`)).toHaveCount(0);
      await page.getByTestId(`${ID}-followup-skip`).click();
      await page.getByTestId(`${ID}-next`).click();
    }
    throw new Error('밑줄 용어가 있는 질문이 나오지 않았습니다');
  });

  // ---------- 코드 점검 탭 (설계서 §13) ----------
  // 1줄: import, 2줄: 가변 기본값(고치면 좋음), 3줄: SQL 이어 붙이기(꼭 고치기)
  const REVIEW_CODE = [
    'import sqlite3',
    'def find(cur, name, seen=[]):',
    '    cur.execute("SELECT * FROM users WHERE name = \'" + name + "\'")',
    '    return cur.fetchall()',
  ].join('\n');

  test('코드 점검: 먼저 짚어 보고, 리뷰와 비교하고, 고쳐서 다시 확인한다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-input`).fill(REVIEW_CODE);
    await page.getByTestId(`${ID}-review-next`).click();

    // 관점 칩은 결함 이름 대신 생각할 질문만 보여 줌
    await page.getByTestId(`${ID}-review-lens-security`).click();
    await expect(page.getByTestId(`${ID}-review-lens-hint`)).not.toContainText('인젝션');

    // 3줄(확정 지적과 같은 곳)과 4줄(그 밖)을 짚음. 메모를 적기 전에는 비교 버튼이 잠김
    await page.getByTestId(`${ID}-review-line-3`).click();
    await page.getByTestId(`${ID}-review-line-4`).click();
    await expect(page.getByTestId(`${ID}-review-submit`)).toBeDisabled();
    await page.getByTestId(`${ID}-review-note-3`).fill('문자열을 이어 붙여 SQL을 만들어요');
    await page.getByTestId(`${ID}-review-note-4`).fill('결과가 많으면 느릴 것 같아요');
    await page.getByTestId(`${ID}-review-submit`).click();

    await expect(page.getByTestId(`${ID}-review-result`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-remaining`)).toContainText('9회');
    await expect(page.getByTestId(`${ID}-review-matched`)).toContainText('3줄');
    await expect(page.getByTestId(`${ID}-review-missed`)).toContainText('기본값');
    await expect(page.getByTestId(`${ID}-review-observed`)).toContainText('4줄');

    // 단계별 힌트: 처음에는 문제와 영향만, 눌러야 방향과 예시가 열림
    const sql = page.getByTestId(`${ID}-review-finding-py-sql-concat`);
    await expect(sql).toContainText('꼭 고치기');
    await expect(sql.getByTestId(`${ID}-review-direction`)).toHaveCount(0);
    await sql.getByTestId(`${ID}-review-hint`).click();
    await expect(sql.getByTestId(`${ID}-review-direction`)).toBeVisible();
    await expect(sql.getByTestId(`${ID}-review-example`)).toHaveCount(0);
    await sql.getByTestId(`${ID}-review-hint`).click();
    await expect(sql.getByTestId(`${ID}-review-example`)).toContainText('?');
    // 설명 속 용어 밑줄
    await sql.getByTestId(`${ID}-term-sql-injection`).click();
    await expect(sql.getByTestId(`${ID}-review-term-detail`)).toContainText('SQL 인젝션');
    // AI 의견은 따로, '틀릴 수 있음' 표시와 함께
    await expect(page.getByTestId(`${ID}-review-opinion-readability-1`)).toContainText('틀릴 수 있음');

    // 고쳐서 다시 확인 (AI 없이 자동 검사만)
    const fixed = REVIEW_CODE.replace('seen=[]', 'seen=None').replace(
      '"SELECT * FROM users WHERE name = \'" + name + "\'"',
      '"SELECT * FROM users WHERE name = ?", (name,)'
    );
    await page.getByTestId(`${ID}-review-edit`).fill(fixed);
    await page.getByTestId(`${ID}-review-recheck`).click();
    await expect(page.getByTestId(`${ID}-review-resolved-py-sql-concat`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-resolved-py-mutable-default`)).toBeVisible();

    // 탭을 옮겼다 와도 결과가 남아 있음
    await page.getByTestId(`${ID}-tab-practice`).click();
    await page.getByTestId(`${ID}-tab-review`).click();
    await expect(page.getByTestId(`${ID}-review-result`)).toBeVisible();

    // 내 기록: 코드 점검 실수 Top 3 (면접 연습 기록이 없어도 보임)
    await page.getByTestId(`${ID}-tab-report`).click();
    await expect(page.getByTestId(`${ID}-report-empty`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-code-mistake-py-sql-concat`)).toContainText('직접 짚은 비율 100%');
    await expect(page.getByTestId(`${ID}-code-mistake-py-sql-concat`)).toContainText('해결한 비율 100%');
    await expect(page.getByTestId(`${ID}-code-mistake-py-mutable-default`)).toContainText('직접 짚은 비율 0%');
  });

  test('코드 점검: 건너뛰면 비교 없이 리뷰만 보고, 연습하기로 이어 가면 이어진 질문이 먼저 나온다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-lang-javascript`).click();
    await page.getByTestId(`${ID}-review-input`).fill('el.innerHTML = text;\nuseEffect(() => { load() });');
    await page.getByTestId(`${ID}-review-next`).click();
    await page.getByTestId(`${ID}-review-skip`).click();
    await expect(page.getByTestId(`${ID}-review-result`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-compare`)).toHaveCount(0);
    const xss = page.getByTestId(`${ID}-review-finding-js-inner-html`);
    await expect(xss).toBeVisible();
    await xss.getByTestId(`${ID}-review-practice`).click();
    await expect(page.getByTestId(`${ID}-setup`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-track-frontend`)).toHaveAttribute('aria-pressed', 'true');
    // 설계서 §27: 고치지 않은 지적과 이어진 질문이 먼저 나오고, 질문 위에 꼬리표가 붙습니다.
    await page.getByTestId(`${ID}-start`).click();
    const link = page.getByTestId(`${ID}-review-link`);
    await expect(link).toBeVisible();
    await expect(link).toContainText('코드 점검과 이어진 질문');
  });

  test('코드 점검: 보는 것과 보지 않는 것을 안내하고, 확인한 항목과 AI 의견 없음을 보여 준다', async ({ page }) => {
    // AI 의견이 0개인 경우만 만들기 위해 2단계 응답(백엔드 Mock 모드)을 받아 의견 목록만 비웁니다.
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'review_ai') return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      json.result.ai_opinions = [];
      return route.fulfill({ response, json });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    const scope = page.getByTestId(`${ID}-review-scope`);
    await scope.locator('summary').click();
    await expect(scope).toContainText('코드를 실제로 실행한 결과');
    await page.getByTestId(`${ID}-review-input`).fill('import requests\nrequests.get(url)\n');
    await page.getByTestId(`${ID}-review-next`).click();
    await page.getByTestId(`${ID}-review-skip`).click();
    const checks = page.getByTestId(`${ID}-review-checks`);
    await expect(checks).toContainText('자동 검사 6개 항목 확인 · 문제 1개 · 통과 5개');
    await checks.locator('summary').click();
    await expect(page.getByTestId(`${ID}-review-check-py-requests-no-timeout`)).toContainText('1곳');
    await expect(page.getByTestId(`${ID}-review-check-py-eval`)).toContainText('발견 안 됨');
    await expect(page.getByTestId(`${ID}-review-no-opinions`)).toBeVisible();
  });

  test('코드 점검: 자동 검사 결과를 먼저 보여 주고, AI 의견은 뒤이어 채운다', async ({ page }) => {
    // 2단계(AI 의견) 응답을 붙잡아 두었다가 풀어 줍니다. 그동안 1단계 결과가 먼저 보여야 합니다.
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'review_ai') return route.continue();
      await held;
      return route.continue();
    });
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-input`).fill('x = eval(text)\n');
    await page.getByTestId(`${ID}-review-next`).click();
    await page.getByTestId(`${ID}-review-skip`).click();
    await expect(page.getByTestId(`${ID}-review-ai-pending`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-finding-py-eval`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-remaining`)).toContainText('10회'); // 아직 차감 전
    // 기다리는 동안에도 다시 확인(규칙만)은 쓸 수 있음
    await page.getByTestId(`${ID}-review-edit`).fill('x = int(text)\n');
    await page.getByTestId(`${ID}-review-recheck`).click();
    await expect(page.getByTestId(`${ID}-review-resolved-py-eval`)).toBeVisible();
    release();
    await expect(page.getByTestId(`${ID}-review-ai-pending`)).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-review-opinion-readability-1`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-remaining`)).toContainText('9회');
  });

  test('코드 점검: 문법 오류는 위치만 알려 주고 하루 횟수에 넣지 않는다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-input`).fill('def f(:\n    pass');
    await page.getByTestId(`${ID}-review-next`).click(); // 1단계에서 바로 알려 줌 (짚어 보기로 가지 않음)
    await expect(page.getByTestId(`${ID}-review-syntax`)).toContainText('1번째 줄');
    await page.getByTestId(`${ID}-review-fix`).click();
    await expect(page.getByTestId(`${ID}-review-input`)).toHaveValue('def f(:\n    pass');
  });

  // 200줄이 넘는 코드: 1~2줄 import·빈 줄, 그다음 43줄짜리 함수 6개 (f3만 eval → 132~173줄)
  const BIG_CODE = ['import requests', '']
    .concat(...[0, 1, 2, 3, 4, 5].map((n) => [
      `def f${n}(url):`,
      ...Array(40).fill('    x = 1'),
      n === 3 ? '    return eval(url)' : '    return x',
      '',
    ]))
    .join('\n');

  test('코드 점검: 큰 코드는 지도에서 AI가 볼 범위를 고르고, 그 안에서만 짚고 의견을 받는다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-input`).fill(BIG_CODE);
    await page.getByTestId(`${ID}-review-next`).click();
    // 자동 검사 문제가 있는 f3을 미리 골라 둠
    await expect(page.getByTestId(`${ID}-review-pick`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-review-outline-f3`)).toHaveAttribute('aria-pressed', 'true');
    await expect(page.getByTestId(`${ID}-review-outline-f3`)).toContainText('자동 검사 1곳');
    await expect(page.getByTestId(`${ID}-review-range`)).toContainText('132~173줄');
    // 지도에서 다른 함수 고르기
    await page.getByTestId(`${ID}-review-outline-f1`).click();
    await expect(page.getByTestId(`${ID}-review-range`)).toContainText('46~87줄');
    // 줄로 직접 고르기: 너무 넓으면 다음으로 못 감
    await page.getByTestId(`${ID}-review-pick-lines`).click();
    await page.getByTestId(`${ID}-review-line-1`).click();
    await page.getByTestId(`${ID}-review-line-250`).click();
    await expect(page.getByTestId(`${ID}-review-range`)).toContainText('줄여 주세요');
    await expect(page.getByTestId(`${ID}-review-range-next`)).toBeDisabled();
    await page.getByTestId(`${ID}-review-pick-outline`).click();
    await page.getByTestId(`${ID}-review-outline-f3`).click();
    await page.getByTestId(`${ID}-review-range-next`).click();
    // 짚어 보기는 고른 범위의 줄만 보여 줌 (원본 줄 번호 그대로)
    await expect(page.getByTestId(`${ID}-review-line-131`)).toHaveCount(0);
    await page.getByTestId(`${ID}-review-line-173`).click();
    await page.getByTestId(`${ID}-review-note-173`).fill('eval이 위험해 보여요');
    await page.getByTestId(`${ID}-review-submit`).click();
    await expect(page.getByTestId(`${ID}-review-ai-range`)).toContainText('132~173줄');
    await expect(page.getByTestId(`${ID}-review-matched`)).toContainText('173줄');
    await expect(page.getByTestId(`${ID}-review-opinion-readability-132`)).toBeVisible(); // 범위 안 첫 줄
    await expect(page.getByTestId(`${ID}-review-remaining`)).toContainText('9회');
    // 다른 부분 점검: 새 점검으로 다시 범위 고르기 (자동 검사는 무료)
    await page.getByTestId(`${ID}-review-other-range`).click();
    await expect(page.getByTestId(`${ID}-review-pick`)).toBeVisible();
  });

  test('하루 답변 한도에 걸리면 안내만 띄우고 작성한 답변은 지우지 않는다', async ({ page }) => {
    // 답변 요청만 429로 바꿉니다. 시작 등 나머지는 백엔드(Mock 모드)가 그대로 처리합니다.
    await page.route('**/api/ai-apps/interview-coach/**', (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      return route.fulfill({
        status: 429,
        contentType: 'application/json',
        body: JSON.stringify({ detail: '오늘 답변 횟수를 다 썼어요. 한국 시간 0시에 다시 열려요.' }),
      });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-error`)).toContainText('오늘 답변 횟수를 다 썼어요');
    await expect(page.getByTestId(`${ID}-answer`)).toHaveValue(WEAK_ANSWER);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
  });

  // ---------- 설계서 §22: 긴 채점 대기 ----------
  test('채점을 기다리는 동안 용어를 보여 주고, 읽는 중에 결과가 오면 보기 버튼을 띄운다', async ({ page }) => {
    let release: () => void = () => {};
    const held = new Promise<void>((resolve) => { release = resolve; });
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      await held;
      return route.continue();
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-waiting-time`)).toContainText('채점 중이에요');
    // 이번 연습 밖 문항의 용어 (서버가 고름). 펼쳐 읽는 중으로 표시됩니다.
    await expect(page.getByTestId(`${ID}-study-term-word`)).toBeVisible();
    await page.getByTestId(`${ID}-study-term-word`).click();
    await expect(page.getByTestId(`${ID}-study-term-short`)).not.toBeEmpty();
    release();
    // 읽던 설명을 갑자기 지우지 않고 버튼으로 알림
    await expect(page.getByTestId(`${ID}-show-result`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-score-card`)).toHaveCount(0);
    await page.getByTestId(`${ID}-show-result`).click();
    await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
  });

  test('채점 중 연결이 끊겨도 서버에 저장된 결과를 다시 불러온다', async ({ page }) => {
    // 서버는 채점·저장을 끝냈지만 응답이 화면에 닿기 전에 연결이 끊긴 상황
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      await route.fetch();
      return route.abort('connectionreset');
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await expect(page.getByTestId(`${ID}-answers-left`)).toHaveText('오늘 남은 답변 30개');
    await answerWeakly(page);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-grade`)).toHaveText('보완 필요');
    await expect(page.getByTestId(`${ID}-answers-left`)).toHaveText('오늘 남은 답변 29개');
  });

  test('끊긴 채점이 저장되지 않았으면 확인을 멈추고 쓴 답으로 다시 제출할 수 있다', async ({ page }) => {
    await page.route('**/api/ai-apps/interview-coach/**', (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      return route.abort('connectionreset'); // 서버에 닿지도 않음 → 저장 없음
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-recovering`)).toContainText('(1/12)');
    await page.getByTestId(`${ID}-recover-stop`).click();
    await expect(page.getByTestId(`${ID}-notice`)).toContainText('확인을 멈췄어요');
    await expect(page.getByTestId(`${ID}-answer`)).toHaveValue(WEAK_ANSWER);
    await page.unroute('**/api/ai-apps/interview-coach/**');
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
  });

  test('새로고침해도 진행 중인 연습을 이어 한다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    const asked = await page.getByTestId(`${ID}-question`).innerText();
    await page.reload();
    // 진입만으로는 API를 부르지 않고, 이어 하기 버튼만 보여 줍니다.
    await page.getByTestId(`${ID}-resume`).click();
    await expect(page.getByTestId(`${ID}-progress`)).toContainText('문항 1 / 3');
    await expect(page.getByTestId(`${ID}-question`)).toHaveText(asked);
    // 답한 뒤 새로고침 → 점수 카드와 꼬리질문으로 돌아옴
    await answerWeakly(page);
    await page.reload();
    await page.getByTestId(`${ID}-resume`).click();
    await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-followup-question`)).not.toBeEmpty();
  });

  // ---- 설계서 §23: 앞단 서버 시간 초과(504)와 쓴 답 지키기 ----
  test('앞단 서버가 504로 끊어도 서버에 저장된 결과를 다시 불러온다', async ({ page }) => {
    // 배포 때 앞에 둔 서버가 60초쯤에서 끊고 HTML 504를 돌려준 상황. 우리 서버는 채점·저장을 끝냄.
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      await route.fetch();
      return route.fulfill({ status: 504, contentType: 'text/html', body: '<html><body>504 Gateway Time-out</body></html>' });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await answerWeakly(page);
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-grade`)).toHaveText('보완 필요');
    await expect(page.getByTestId(`${ID}-answers-left`)).toHaveText('오늘 남은 답변 29개');
  });

  test('서비스가 낸 502는 오류 화면으로 가고, 이어 하면 쓴 답이 입력칸에 다시 채워진다', async ({ page }) => {
    await page.route('**/api/ai-apps/interview-coach/**', (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      return route.fulfill({
        status: 502,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'AI 서비스(interview-coach) 실행 중 격리된 오류가 발생했습니다. 잠시 뒤 다시 시도해 주세요.' }),
      });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await page.unroute('**/api/ai-apps/interview-coach/**');
    await page.getByTestId('back-to-dashboard-btn').click();
    await openApp(page);
    await page.getByTestId(`${ID}-resume`).click();
    await expect(page.getByTestId(`${ID}-answer`)).toHaveValue(WEAK_ANSWER);
    await page.getByTestId(`${ID}-submit`).click();
    await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
  });

  test('제출 전에 새로고침해도 쓰던 답이 남아 있다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await page.getByTestId(`${ID}-answer`).fill(WEAK_ANSWER);
    await page.reload();
    await page.getByTestId(`${ID}-resume`).click();
    await expect(page.getByTestId(`${ID}-answer`)).toHaveValue(WEAK_ANSWER);
  });

  test('이어 하기로 돌아온 점수 카드에서도 내 답변과 꼬리질문 답을 볼 수 있다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await answerWeakly(page);
    const followupAnswer = '잘 모르지만 다시 생각해 보면 이 부분을 더 신경 써야 할 것 같습니다.';
    await page.getByTestId(`${ID}-followup-answer`).fill(followupAnswer);
    await page.getByTestId(`${ID}-followup-submit`).click();
    await expect(page.getByTestId(`${ID}-improved`)).toBeVisible();
    await page.reload();
    await page.getByTestId(`${ID}-resume`).click();
    await expect(page.getByTestId(`${ID}-score-card`)).toBeVisible();
    await page.getByText('내 답변 보기 (근거 문장 표시)').click();
    await expect(page.getByTestId(`${ID}-my-answer`)).toHaveText(WEAK_ANSWER);
    await expect(page.getByTestId(`${ID}-my-followup`)).toContainText(followupAnswer);
  });

  test('코드 점검: AI 의견 요청이 504로 끊겨도 자동 검사 결과는 남는다', async ({ page }) => {
    await page.route('**/api/ai-apps/interview-coach/**', (route) => {
      if (route.request().postDataJSON()?.action !== 'review_ai') return route.continue();
      return route.fulfill({ status: 504, contentType: 'text/html', body: '<html><body>504 Gateway Time-out</body></html>' });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-tab-review`).click();
    await page.getByTestId(`${ID}-review-input`).fill('x = eval(text)\n');
    await page.getByTestId(`${ID}-review-next`).click();
    await page.getByTestId(`${ID}-review-skip`).click();
    await expect(page.getByTestId(`${ID}-review-ai-down`)).toBeVisible();
    await expect(page.getByTestId('service-error-fallback')).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-review-finding-py-eval`)).toBeVisible();
  });

  test('기록이 없으면 내 기록 탭에 안내가 나온다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-tab-report`).click();
    await expect(page.getByTestId(`${ID}-report-empty`)).toBeVisible();
  });

  test('서비스 오류는 이 앱 안에서만 격리된다', async ({ page }) => {
    await page.route('**/api/ai-apps/interview-coach/**', (route) =>
      route.fulfill({
        status: 500,
        contentType: 'application/json',
        body: JSON.stringify({ detail: 'injected' }),
      })
    );
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await expect(page.getByTestId('service-error-fallback')).toBeVisible();
    await expect(page.getByTestId('back-to-dashboard-btn')).toBeVisible();
  });

  // ---------- 같은 질문 다시 풀기 (설계서 §24) ----------
  test('내 기록에서 다시 풀기: 지난번 점수를 보고 답한 뒤 지난번과 비교한다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await answerWeakly(page);

    await page.getByTestId(`${ID}-tab-report`).click();
    await expect(page.getByTestId(`${ID}-weak-points`)).toBeVisible();
    await expect(page.locator(`[data-testid^="${ID}-weak-fixed-"]`)).toHaveCount(0);
    await page.locator(`[data-testid^="${ID}-retry-"]`).first().click();

    // 1문항짜리 연습. 머리에 지난번 점수가 보이고, 지난번 답은 채점 전에는 보이지 않습니다.
    await expect(page.getByTestId(`${ID}-retry-badge`)).toContainText('다시 풀기 · 지난번 0점');
    await expect(page.getByTestId(`${ID}-compare`)).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-compare-prev-answer`)).toHaveCount(0);

    await page.getByTestId(`${ID}-answer`).fill(`${WEAK_ANSWER} 이번에는 조금 더 길게 써 봅니다.`);
    await page.getByTestId(`${ID}-submit`).click();
    const compare = page.getByTestId(`${ID}-compare`);
    await expect(compare).toBeVisible();
    await expect(page.getByTestId(`${ID}-compare-score`)).toContainText('0점 → 0점');
    await expect(page.getByTestId(`${ID}-compare-still`)).toBeVisible();
    await expect(page.getByTestId(`${ID}-compare-gained`)).toHaveCount(0);
    // 두 번 다 '안 다룸'이라 판정 변화가 없어, 경계 안내도 나오지 않습니다 (설계서 §26).
    await expect(page.getByTestId(`${ID}-compare-edge-note`)).toHaveCount(0);
    // 지난번 답은 접힌 상자를 열어야 보입니다.
    await expect(page.getByTestId(`${ID}-compare-prev-answer`)).toBeHidden();
    await compare.locator('summary').click();
    await expect(page.getByTestId(`${ID}-compare-prev-answer`)).toHaveText(WEAK_ANSWER);

    await page.getByTestId(`${ID}-followup-skip`).click();
    await page.getByTestId(`${ID}-next`).click();
    await expect(page.getByTestId(`${ID}-summary`)).toBeVisible();
    await page.getByTestId(`${ID}-open-report`).click();
    await expect(page.getByTestId(`${ID}-recent-retry-0`)).toHaveText('다시 풀기');
  });

  test('연습 요약에서 보완할 문항을 바로 다시 푼다', async ({ page }) => {
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    for (let i = 0; i < 3; i += 1) {
      await answerWeakly(page);
      await page.getByTestId(`${ID}-followup-skip`).click();
      await page.getByTestId(`${ID}-next`).click();
    }
    await expect(page.getByTestId(`${ID}-summary`)).toBeVisible();
    const firstQuestion = (await page.getByTestId(`${ID}-summary`).locator('tbody tr').first().locator('td').first().innerText())
      .replace(/^1\.\s*/, '')
      .trim();
    await page.getByTestId(`${ID}-summary-retry-0`).click();
    await expect(page.getByTestId(`${ID}-retry-badge`)).toContainText('지난번 0점');
    // 요약 표는 원래 질문 문장, 문항 화면은 상황 질문이라 글자가 다를 수 있어 채점 뒤 '원래 질문'으로 확인합니다.
    await answerWeakly(page);
    await expect(page.getByTestId(`${ID}-base-question`)).toContainText(firstQuestion.slice(0, 15));
  });

  test('비교 상자는 점수 차이와 새로 다룬·놓친 포인트를 나누고, 경계 변화를 따로 표시한다', async ({ page }) => {
    // Mock 채점으로는 질문마다 다른 채점표 단어를 맞히기 어려워, 서버 응답의 비교 부분만 바꿔 화면 표시를 확인합니다.
    // (비교를 나누는 규칙 자체는 pytest의 compare_points 테스트가 확인합니다.)
    await page.route('**/api/ai-apps/interview-coach/**', async (route) => {
      if (route.request().postDataJSON()?.action !== 'answer') return route.continue();
      const response = await route.fetch();
      const json = await response.json();
      if (json.result?.compare) {
        const [a, b, ...rest] = json.result.points;
        json.result.score = 70;
        json.result.compare = {
          ...json.result.compare,
          prev_score: 40,
          // a: 부분 → 다룸(경계 변화), b: 다룸 → 안 다룸(확실한 변화), 나머지: 두 번 다 안 다룸
          gained: [{ id: a.id, label: a.label, prev: 'partial', now: 'covered', edge: true }],
          lost: [{ id: b.id, label: b.label, prev: 'covered', now: 'missing', edge: false }],
          still: rest.map((p) => ({ id: p.id, label: p.label, prev: 'missing', now: 'missing', edge: false })),
        };
      }
      return route.fulfill({ response, json });
    });
    await openApp(page);
    await page.getByTestId(`${ID}-start`).click();
    await answerWeakly(page);
    await page.getByTestId(`${ID}-tab-report`).click();
    await page.locator(`[data-testid^="${ID}-retry-"]`).first().click();
    await answerWeakly(page);
    await expect(page.getByTestId(`${ID}-compare-score`)).toContainText('40점 → 70점');
    await expect(page.getByTestId(`${ID}-compare-score`)).toContainText('+30');
    await expect(page.getByTestId(`${ID}-compare-gained`).locator('li')).toHaveCount(1);
    await expect(page.getByTestId(`${ID}-compare-lost`).locator('li')).toHaveCount(1);
    // 설계서 §26: 판정 변화 기호, '부분'이 낀 변화에만 '경계' 꼬리표, 그리고 안내 문장
    const gained = page.getByTestId(`${ID}-compare-gained`).locator('li');
    await expect(gained).toContainText('△ → ✓');
    await expect(gained.locator(`[data-testid^="${ID}-compare-edge-"]`)).toHaveText('경계');
    const lost = page.getByTestId(`${ID}-compare-lost`).locator('li');
    await expect(lost).toContainText('✓ → ✕');
    await expect(lost.locator(`[data-testid^="${ID}-compare-edge-"]`)).toHaveCount(0);
    await expect(page.getByTestId(`${ID}-compare-edge-note`)).toContainText('측정 약 1%');
  });
});

