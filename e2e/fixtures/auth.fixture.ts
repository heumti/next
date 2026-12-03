import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { expect, Page, APIRequestContext } from '@playwright/test';

export const BACKEND_URL = 'http://localhost:8000';

export function readBackendEnv(): Record<string, string> {
  const envPath = path.resolve(__dirname, '../../backend/.env');
  const content = fs.readFileSync(envPath, 'utf-8');
  const result: Record<string, string> = {};
  for (const line of content.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx > 0) {
      const key = trimmed.slice(0, idx).trim();
      const val = trimmed.slice(idx + 1).trim();
      result[key] = val;
    }
  }
  return result;
}

export function getAdminCredentials() {
  // playwright.config.ts가 실행마다 생성해 백엔드에 주입한 값을 우선 사용합니다.
  if (process.env.E2E_ADMIN_PASSWORD) {
    return {
      username: process.env.E2E_ADMIN_USERNAME || 'admin',
      password: process.env.E2E_ADMIN_PASSWORD,
    };
  }
  const env = readBackendEnv();
  return {
    username: env.ADMIN_USERNAME || 'admin',
    password: env.ADMIN_PASSWORD,
  };
}

export function resetTestDb() {
  const backendDir = path.resolve(__dirname, '../../backend');
  const pythonExe = path.join(backendDir, '.venv', 'Scripts', 'python.exe');
  const dbPath = path.join(backendDir, 'test_app.db');
  if (!fs.existsSync(dbPath)) return;

  // 서비스 전용 테이블(app_{pkg}_*)도 함께 비웁니다.
  const script = `
import sqlite3, sys
conn = sqlite3.connect(sys.argv[1])
conn.execute("PRAGMA foreign_keys=ON")
for (name,) in conn.execute("SELECT name FROM sqlite_master WHERE type='table' AND name LIKE 'app!_%' ESCAPE '!'").fetchall():
    conn.execute(f'DELETE FROM "{name}"')
conn.execute("DELETE FROM service_usage_logs")
conn.execute("DELETE FROM user_service_stats")
conn.execute("DELETE FROM blocked_emails")
conn.execute("DELETE FROM users WHERE role != 'ADMIN'")
conn.commit()
conn.close()
`;
  execFileSync(pythonExe, ['-c', script, dbPath], { cwd: backendDir });
}

export async function registerUserViaApi(
  request: APIRequestContext,
  user: { username: string; name: string; email: string; password: string }
) {
  const res = await request.post(`${BACKEND_URL}/api/auth/register`, {
    data: user,
  });
  expect(res.status()).toBe(201);
  return res.json();
}

export async function loginViaUI(
  page: Page,
  creds: { username: string; password: string }
) {
  await page.goto('/login');
  await expect(page.getByTestId('login-form')).toBeVisible();
  await page.getByTestId('login-username').fill(creds.username);
  await page.getByTestId('login-password').fill(creds.password);
  await page.getByTestId('login-submit').click();
  await expect(page).toHaveURL('/');
}

export async function registerViaUI(
  page: Page,
  user: { username: string; name: string; email: string; password: string }
) {
  await page.goto('/register');
  await page.getByTestId('register-username').fill(user.username);
  await page.getByTestId('register-name').fill(user.name);
  await page.getByTestId('register-email').fill(user.email);
  await page.getByTestId('register-password').fill(user.password);
  await page.getByTestId('register-submit').click();
}
