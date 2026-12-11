import { defineConfig, devices } from '@playwright/test';

// Keep the E2E servers separate from an ordinary local dev session. Reusing a
// server on :3000 can leave the preview app's compiled origins out of sync with
// the isolated proxy used by this config.
const idePort = Number(process.env.PLAYWRIGHT_IDE_PORT || 3100);
const previewPort = Number(process.env.PLAYWRIGHT_PREVIEW_PORT || 3101);
const baseURL = `http://localhost:${idePort}`;

/**
 * Playwright configuration for Zakamurai end-to-end tests.
 * To run smoke tests: npm run test:e2e
 * To run screenshot tests: npm run test:visual
 */
export default defineConfig({
  testDir: './tests/visual',
  timeout: 90_000,
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 2 : 0,
  // The visual suite runs the in-browser WASM compiler; concurrent browser
  // workers can starve builds and make unrelated UI checks time out locally.
  workers: 1,
  reporter: 'list',
  expect: {
    toHaveScreenshot: {
      // Linux font/antialiasing differs slightly across runners; keep tight
      // enough to catch real UI regressions while allowing CI baselines.
      maxDiffPixelRatio: 0.05,
    },
  },
  use: {
    baseURL,
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'] },
    },
    {
      name: 'webkit',
      use: { ...devices['Desktop Safari'] },
    },
  ],
  webServer: {
    // Build/preview regression exercises the production two-origin boundary.
    command: `NEXT_DIST_DIR=.next-e2e PLAYWRIGHT_IDE_PORT=${idePort} PLAYWRIGHT_PREVIEW_PORT=${previewPort} npm run dev:isolated`,
    url: `http://127.0.0.1:${idePort}`,
    reuseExistingServer: false,
    stdout: 'ignore',
    stderr: 'pipe',
    timeout: 120000,
  },
});
