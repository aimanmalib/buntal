import { defineConfig, devices } from '@playwright/test';

// The app specs drive the real Electron app through Playwright's _electron API. The web specs open the browser
// simulation (docs/play) in Chromium and in WebKit as an iPhone 13: npx playwright install chromium-headless-shell webkit
const WEB = /web-.*\.spec\.ts/;
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? 'line' : 'list',
  projects: [
    { name: 'electron', testIgnore: WEB },
    { name: 'web-chromium', testMatch: WEB, use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
    { name: 'web-iphone', testMatch: WEB, use: { ...devices['iPhone 13'] } },
  ],
});
