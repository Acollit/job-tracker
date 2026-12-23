import { defineConfig, devices } from '@playwright/test'

/**
 * E2E-прогон: Vite dev-сервер (5173) + PHP API (8787) на чистой SQLite-базе var/e2e.sqlite.
 * Перед запуском `npm run test:e2e` скрипт pretest:e2e пересоздаёт базу.
 * Локально можно указать свой Chromium: PLAYWRIGHT_CHROMIUM_EXECUTABLE=/path/to/chrome.
 */
export default defineConfig({
  testDir: './e2e',
  outputDir: './test-results',
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  forbidOnly: Boolean(process.env.CI),
  timeout: 30_000,
  expect: { timeout: 7_000 },
  reporter: process.env.CI ? [['list'], ['html', { open: 'never' }]] : 'list',
  use: {
    baseURL: 'http://localhost:5173',
    locale: 'ru-RU',
    timezoneId: 'Europe/Moscow',
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    launchOptions: {
      executablePath: process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE || undefined,
    },
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } },
    },
  ],
  webServer: [
    {
      command: 'node scripts/start-api.mjs',
      url: 'http://127.0.0.1:8787/api/index.php?r=auth/me',
      reuseExistingServer: !process.env.CI,
      timeout: 60_000,
    },
    {
      command: 'npm run dev',
      url: 'http://localhost:5173',
      reuseExistingServer: !process.env.CI,
      timeout: 120_000,
    },
  ],
})
