import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['test/engine/**/*.test.ts', 'test/forge/**/*.test.ts'],
    environment: 'node',
    // Property tests run 1,000 cases each by default; a soak (EA_PROPERTY_RUNS=20000) needs more time.
    testTimeout: 300_000,
  },
});
