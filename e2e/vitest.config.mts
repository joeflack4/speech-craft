import { defineConfig } from 'vitest/config';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    root: import.meta.dirname,
    include: ['*.test.ts'],
    // In another engine than Chromium, every line of the report names it.
    name: process.env.E2E_BROWSER || undefined,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 60_000,
  },
});
