import { defineConfig, devices } from '@playwright/test';
import { mkdtempSync } from 'fs';
import { tmpdir } from 'os';
import path from 'path';
import { API_PORT, API_URL, E2E_MONGO_URI, WEB_PORT, WEB_URL } from './env';

/**
 * Starts its own API (port 5199) and frontend (5198) against a throwaway
 * MongoDB database, so runs never touch development data. The database is
 * dropped in global teardown; uploaded photos go to a temp folder.
 */
if (!/test/i.test(E2E_MONGO_URI)) {
  throw new Error('E2E_MONGO_URI must name a test database (it gets dropped)');
}

export default defineConfig({
  testDir: './tests',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  globalTeardown: './global-teardown.ts',
  use: {
    baseURL: WEB_URL,
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
  },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'npx tsx src/server.ts',
      cwd: path.join(__dirname, '..', 'backend'),
      url: `${API_URL}/health`,
      reuseExistingServer: false,
      timeout: 120_000,
      env: {
        MONGO_URI: E2E_MONGO_URI,
        PORT: String(API_PORT),
        // development: demo guard account + emails printed instead of sent
        NODE_ENV: 'development',
        FRONTEND_URL: WEB_URL,
        IMAGE_BASE_URL: `http://localhost:${API_PORT}`,
        UPLOADS_DIR: mkdtempSync(path.join(tmpdir(), 'clf-e2e-uploads-')),
        JWT_ACCESS_SECRET: 'e2e-access-secret',
        JWT_REFRESH_SECRET: 'e2e-refresh-secret',
      },
    },
    {
      command: `npx vite --port ${WEB_PORT} --strictPort`,
      cwd: path.join(__dirname, '..', 'frontend'),
      url: WEB_URL,
      reuseExistingServer: false,
      timeout: 120_000,
      env: { VITE_API_BASE_URL: API_URL },
    },
  ],
});
