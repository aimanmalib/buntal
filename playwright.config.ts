import { defineConfig } from '@playwright/test';

// End-to-end tests drive the real Electron app through Playwright's _electron API (no browser download needed).
export default defineConfig({
  testDir: 'e2e',
  timeout: 60_000,
  retries: process.env.CI ? 1 : 0,
  workers: 1,
  reporter: process.env.CI ? 'line' : 'list',
});
