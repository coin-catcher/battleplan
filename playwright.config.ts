import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  testDir: 'playwright',
  fullyParallel: false,
  forbidOnly: Boolean(process.env.CI),
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  timeout: 180_000,
  reporter: [['list']],
  // Do not run `npm run build` here: production `ng build` overwrites `dist/frontend/browser`
  // and resets `<base href="/">`, which breaks Electron `loadFile` (CI Playwright electron specs).
  webServer: {
    command: 'npx ng serve --host 127.0.0.1 --port 4200 --configuration development',
    url: 'http://127.0.0.1:4200',
    reuseExistingServer: !process.env.CI,
    timeout: 300_000,
  },
  projects: [
    {
      name: 'electron',
      testMatch: ['**/*electron*.spec.ts'],
      timeout: 240_000,
    },
    {
      name: 'browser',
      testIgnore: ['**/*electron*.spec.ts'],
      use: {
        baseURL: 'http://127.0.0.1:4200',
        trace: 'on-first-retry',
        navigationTimeout: 60_000,
        actionTimeout: 30_000,
        ...devices['Desktop Chrome'],
      },
    },
  ],
});