import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';
import crypto from 'node:crypto';

// Ensure local E2E health checks and browser requests bypass any host HTTP proxy
delete process.env.http_proxy;
delete process.env.https_proxy;
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
process.env.NO_PROXY = 'localhost,127.0.0.1';
process.env.no_proxy = 'localhost,127.0.0.1';

// E2E 전용 시크릿: backend/.env 실값 없이도 검증이 가능하도록 실행마다 생성합니다.
// (메인 프로세스에서 한 번 만들고 워커는 환경변수로 상속받습니다.)
process.env.E2E_ADMIN_USERNAME ??= 'admin';
process.env.E2E_ADMIN_PASSWORD ??= `E2e!${crypto.randomBytes(12).toString('hex')}`;
process.env.E2E_JWT_SECRET_KEY ??= crypto.randomBytes(32).toString('hex');

const testDbPath = path.resolve(__dirname, '../backend/test_app.db');
for (const suffix of ['', '-journal', '-wal', '-shm']) {
  const target = `${testDbPath}${suffix}`;
  if (fs.existsSync(target)) {
    try {
      fs.unlinkSync(target);
    } catch {
      // ignore if locked
    }
  }
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 45_000,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:5173',
    trace: 'on-first-retry',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
  ],
  webServer: [
    {
      command:
        '..\\backend\\.venv\\Scripts\\python.exe -m uvicorn app.main:app --port 8000 --timeout-graceful-shutdown 1',
      cwd: path.resolve(__dirname, '../backend'),
      url: 'http://localhost:8000/api/health',
      reuseExistingServer: false,
      timeout: 30_000,
      env: {
        ...process.env,
        DATABASE_URL: 'sqlite:///./test_app.db',
        OPENAI_MOCK_MODE: 'true',
        OPENAI_API_KEY: 'sk-e2e-mock-key',
        JWT_SECRET_KEY: process.env.E2E_JWT_SECRET_KEY!,
        ADMIN_USERNAME: process.env.E2E_ADMIN_USERNAME!,
        ADMIN_PASSWORD: process.env.E2E_ADMIN_PASSWORD!,
        ENABLE_TEST_FIXTURE_SERVICES: 'true',
        // backend/.env에 실제 DART 키가 있어도 E2E는 외부 API를 부르지 않습니다.
        EXTERNAL_DATA_MOCK_MODE: 'true',
        // 개인 backend/.env의 AI 제공자 설정이 E2E에 섞이지 않게 기본값으로 고정
        OPENAI_BASE_URL: '',
        OPENAI_JSON_STRATEGY: 'schema',
      },
    },
    {
      command: 'node ./node_modules/vite/bin/vite.js --port 5173',
      cwd: path.resolve(__dirname, '../frontend'),
      url: 'http://localhost:5173',
      reuseExistingServer: false,
      timeout: 30_000,
    },
  ],
});
