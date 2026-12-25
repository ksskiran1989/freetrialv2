import { defineConfig, devices } from '@playwright/test';
import dotenv from 'dotenv';

dotenv.config({ path: '.env.qa.local' });
dotenv.config({ path: '.env.local' });

const chromiumChannel = process.env.PLAYWRIGHT_CHROMIUM_CHANNEL
  || (process.platform === 'win32' ? 'msedge' : undefined);
const maximizeBrowser = process.env.PLAYWRIGHT_MAXIMIZE === 'true';
if (chromiumChannel && chromiumChannel !== 'chrome' && chromiumChannel !== 'msedge') {
  throw new Error('PLAYWRIGHT_CHROMIUM_CHANNEL must be chrome or msedge.');
}
/**
 * Read environment variables from file.
 * https://github.com/motdotla/dotenv
 */
// import dotenv from 'dotenv';
// import path from 'path';
// dotenv.config({ path: path.resolve(__dirname, '.env') });

/**
 * See https://playwright.dev/docs/test-configuration.
 */
export default defineConfig({
  testDir: './tests',
  /* Run tests in files in parallel */
  fullyParallel: false,
  /* Fail the build on CI if you accidentally left test.only in the source code. */
  forbidOnly: !!process.env.CI,
  /* Retry on CI only */
  retries: process.env.CI && process.env.RUN_LIVE_WORKFLOW !== 'true' ? 2 : 0,
  /* Opt out of parallel tests on CI. */
  workers: 1,
  reporter: [
    ['list'],
    ['html', { open: 'never' }],
    ['./reporters/workflowSummaryReporter.ts'],
    // One log file per day in test-logs/, plus copies of failure artifacts; survives later runs.
    ['./reporters/dailyTestLogReporter.ts'],
  ],
  /* Shared settings for all the projects below. See https://playwright.dev/docs/api/class-testoptions. */
  use: {
    /* Base URL to use in actions like `await page.goto('')`. */
    baseURL: process.env.BASE_URL ?? 'https://beta.registeredemail.com',
    // Live runs are headed unless PLAYWRIGHT_HEADLESS=true (e.g. Jenkins as a Windows service has no desktop for a window).
    headless: process.env.PLAYWRIGHT_HEADLESS
      ? process.env.PLAYWRIGHT_HEADLESS === 'true'
      : process.env.RUN_LIVE_WORKFLOW !== 'true',
    screenshot: 'only-on-failure',

    trace: process.env.RUN_LIVE_WORKFLOW === 'true' ? 'retain-on-failure' : 'on-first-retry',
  },

  /* Configure projects for major browsers */
  projects: [
    {
      name: 'chromium',
      use: {
        ...(maximizeBrowser
          ? { viewport: null, launchOptions: { args: ['--start-maximized'] } }
          : devices['Desktop Chrome']),
        ...(chromiumChannel === 'chrome'
          ? { channel: 'chrome' }
          : chromiumChannel === 'msedge'
            ? { channel: 'msedge' }
            : {}),
      },
    },

    {
      name: 'firefox',
      use: { ...devices['Desktop Firefox'] },
    },

    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },

    /* Test against mobile viewports. */
    // {
    //   name: 'Mobile Chrome',
    //   use: { ...devices['Pixel 5'] },
    // },
    // {
    //   name: 'Mobile Safari',
    //   use: { ...devices['iPhone 12'] },
    // },

    /* Test against branded browsers. */
    // {
    //   name: 'Microsoft Edge',
    //   use: { ...devices['Desktop Edge'], channel: 'msedge' },
    // },
    // {
    //   name: 'Google Chrome',
    //   use: { ...devices['Desktop Chrome'], channel: 'chrome' },
    // },
  ],

  /* Run your local dev server before starting the tests */
  // webServer: {
  //   command: 'npm run start',
  //   url: 'http://localhost:3000',
  //   reuseExistingServer: !process.env.CI,
  // },
});
