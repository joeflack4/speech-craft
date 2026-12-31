import { readdirSync } from 'node:fs';
import { defineConfig } from 'vitest/config';
import { shareOf } from './parts.mts';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    root: import.meta.dirname,
    // Every file, or the share of them that E2E_PART names (parts.mts).
    include: process.env.E2E_PART ? shareOf(readdirSync(import.meta.dirname), process.env.E2E_PART) : ['*.test.ts'],
    // In another engine than Chromium, every line of the report names it.
    name: process.env.E2E_BROWSER || undefined,
    fileParallelism: false,
    testTimeout: 180_000,
    hookTimeout: 60_000,
  },
});
