// Playwright setup for the kernel e2e — client/test/kernel.spec.ts.
//
// One browser (chromium family), one viewport (the kernel journey's 390×844),
// one server: `scripts/preview.py --compress` serves the repo at `/` and
// `client/dist` at `/app/` with the production CSP header, so a policy
// violation fails here before it reaches nginx. The build runs first because
// the preview serves `dist/`, never source.
//
// `channel: 'chrome'` rather than the bundled Chromium: the app plays H.264,
// and the installed stable Chrome guarantees the codecs and the pinned
// browser revision the same way without a second download.

import { defineConfig, devices } from 'playwright/test';

const PORT = 4321;
const ORIGIN = `http://127.0.0.1:${PORT}`;

export default defineConfig({
  testDir: './test',
  // The e2e journeys are `*.spec.ts`; the Vitest unit/contract suites are
  // `*.test.ts` under `test/unit`. Playwright's default pattern would collect
  // both, and the unit files are not browser scripts.
  testMatch: '**/*.spec.ts',
  fullyParallel: false,
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 10_000 },
  reporter: [['list']],
  use: {
    baseURL: ORIGIN,
    viewport: { width: 390, height: 844 },
    trace: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: { ...devices['Desktop Chrome'], channel: 'chrome', viewport: { width: 390, height: 844 } },
    },
  ],
  webServer: {
    command: `npm run build && python3 ../scripts/preview.py --compress --port ${PORT}`,
    url: `${ORIGIN}/app/`,
    reuseExistingServer: true,
    timeout: 180_000,
  },
});
