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
    command:
      'python3 -m http.server 4174 --bind 127.0.0.1 --directory apps/mobile/dist-profile-fixture',
    url: 'http://127.0.0.1:4174',
    reuseExistingServer: false,
  },
});
