import { defineConfig, devices } from '@playwright/test';
import path from 'path';
import { PUBLISHABLE_KEY, SUPABASE_URL, WEB_PORT, WEB_URL } from './env';

/**
 * Starts the frontend against the local Supabase stack. Test accounts end in
 * @e2e.test and are deleted in global teardown.
 */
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
  webServer: {
    command: `npx vite --port ${WEB_PORT} --strictPort`,
    cwd: path.join(__dirname, '..', 'frontend'),
    url: WEB_URL,
    reuseExistingServer: false,
    timeout: 120_000,
    env: { VITE_SUPABASE_URL: SUPABASE_URL, VITE_SUPABASE_PUBLISHABLE_KEY: PUBLISHABLE_KEY },
  },
});
