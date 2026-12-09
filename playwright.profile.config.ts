import { defineConfig } from '@playwright/test';

export default defineConfig({
  testDir: './tests',
  testMatch: 'profile-onboarding.fixture.ts',
  workers: 1,
  use: {
    baseURL: 'http://127.0.0.1:4174',
    channel: process.env.PLAYWRIGHT_DOWNLOAD_BROWSER ? 'chromium' : 'chrome',
    headless: true,
  },
  webServer: {
    command: 'python3 scripts/serve-web-fixture.py',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
  },
});
