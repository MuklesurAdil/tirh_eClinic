import { defineConfig, devices } from '@playwright/test';

const webUrl = 'http://localhost:3100';
const apiUrl = 'http://localhost:3101';
const databaseUrl = 'postgresql://eclinic:eclinic@localhost:5432/eclinic_test';

export default defineConfig({
  testDir: './e2e',
  fullyParallel: false,
  workers: 1,
  retries: 0,
  timeout: 120_000,
  expect: { timeout: 20_000 },
  globalSetup: './e2e/global-setup.mjs',
  use: { baseURL: webUrl, trace: 'retain-on-failure' },
  projects: [{ name: 'chromium', use: { ...devices['Desktop Chrome'] } }],
  webServer: [
    {
      command: 'node dist/main.js',
      cwd: 'apps/api',
      env: {
        ...process.env,
        DATABASE_URL: databaseUrl,
        PORT: '3101',
        OTP_DEBUG: 'true',
        CORS_ORIGIN: webUrl,
        WEB_PUBLIC_URL: webUrl,
        VIDEO_DRIVER: 'mock',
        NODE_ENV: 'development',
      },
      url: `${apiUrl}/health`,
      timeout: 120_000,
      reuseExistingServer: false,
    },
    {
      command: 'npx next dev --port 3100',
      cwd: 'apps/web',
      env: { ...process.env, NEXT_PUBLIC_API_URL: apiUrl },
      url: webUrl,
      timeout: 180_000,
      reuseExistingServer: false,
    },
  ],
});
