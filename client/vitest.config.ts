// Vitest configuration for the app's unit and contract suites.
//
// Only `*.test.ts` is collected — the `*.spec.ts` files under `test/` are the
// Playwright journeys and run through `test:e2e`. Keeping the pattern here is
// what makes `test:unit` a unit run instead of a second e2e launcher.

import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/**/*.test.ts'],
    environment: 'node',
  },
});
