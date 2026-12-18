import { existsSync } from 'node:fs';
import { defineConfig } from '@playwright/test';

// No connectOverCDP, browser profile or external server. Playwright creates a
// fresh private context for every case. A stock Mac can reuse installed Chrome.
const macChrome = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const channel = process.platform === 'darwin' && existsSync(macChrome) ? 'chrome' : undefined;

const release = process.env.SANTA_QA_RELEASE === '1';

export default defineConfig({
  testDir: './qa',
  testMatch: release ? '**/release.check.mjs' : '**/*.spec.mjs',
  outputDir: release ? 'test-results/release' : 'test-results/demo',
  workers: 1,
  forbidOnly: true,
  timeout: 35_000,
  reporter: 'line',
  use: {
    browserName: 'chromium', channel, headless: true,
    serviceWorkers: 'block', locale: 'en-IN', timezoneId: 'Asia/Kolkata',
    // Auth and private reveals should not be retained as trace artifacts.
    trace: 'off', screenshot: 'off', video: 'off',
  },
  projects: [
    { name: 'desktop', use: { viewport: { width: 1440, height: 960 } } },
    { name: 'phone', use: { viewport: { width: 390, height: 844 },
      isMobile: true, hasTouch: true, reducedMotion: 'reduce' } },
  ],
});
