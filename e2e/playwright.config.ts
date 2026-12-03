import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import fs from 'node:fs';

// Ensure local E2E health checks and browser requests bypass any host HTTP proxy
delete process.env.http_proxy;
delete process.env.https_proxy;
delete process.env.HTTP_PROXY;
delete process.env.HTTPS_PROXY;
process.env.NO_PROXY = 'localhost,127.0.0.1';
process.env.no_proxy = 'localhost,127.0.0.1';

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
