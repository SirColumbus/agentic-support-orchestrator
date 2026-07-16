import { defineConfig, devices } from '@playwright/test';

export default defineConfig({
  expect: { timeout: 10_000 },
  forbidOnly: true,
  fullyParallel: false,
  globalSetup: './tests/e2e/global-setup.ts',
  outputDir: 'test-results/playwright',
  projects: [
    {
      name: 'chromium-desktop',
      testMatch: /(?:phase-2|cross-browser)\.spec\.ts/u,
      use: { ...devices['Desktop Chrome'], viewport: { height: 1000, width: 1440 } },
    },
    {
      name: 'chromium-mobile',
      testMatch: /mobile\.spec\.ts/u,
      use: { ...devices['Pixel 5'], viewport: { height: 844, width: 390 } },
    },
    {
      name: 'firefox-desktop',
      testMatch: /cross-browser\.spec\.ts/u,
      use: { ...devices['Desktop Firefox'], viewport: { height: 1000, width: 1440 } },
    },
    {
      name: 'webkit-desktop',
      testMatch: /cross-browser\.spec\.ts/u,
      use: { ...devices['Desktop Safari'], viewport: { height: 1000, width: 1440 } },
    },
  ],
  reporter:
    process.env['CI'] === 'true' ? [['list'], ['github']] : [['list'], ['html', { open: 'never' }]],
  retries: 0,
  testDir: './tests/e2e',
  timeout: 45_000,
  use: {
    baseURL: 'http://127.0.0.1:3000',
    screenshot: 'only-on-failure',
    trace: 'retain-on-failure',
    video: 'retain-on-failure',
  },
  webServer: [
    {
      command: 'NEXT_PUBLIC_SUPPORT_AGENT_MODE=fixture npm run dev:web',
      reuseExistingServer: process.env['CI'] !== 'true',
      stderr: 'pipe',
      stdout: 'pipe',
      timeout: 120_000,
      url: 'http://127.0.0.1:3000/api/health/ready',
    },
    {
      command:
        'WORKER_JOB_MODE=enabled SUPPORT_AGENT_MODE=fixture COMMERCE_PROVIDER_MODE=fixture npm run dev:worker',
      reuseExistingServer: process.env['CI'] !== 'true',
      stderr: 'pipe',
      stdout: 'pipe',
      timeout: 120_000,
      url: 'http://127.0.0.1:8081/health/ready',
    },
  ],
  workers: 1,
});
