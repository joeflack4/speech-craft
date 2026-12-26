import { configDefaults, defineConfig } from 'vitest/config';

/** The load test takes the processor, so it runs after the others, not beside them. */
const LOAD = 'packages/server/test/bots-soak.test.ts';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    testTimeout: 20000,
    // Tests never call a model: the helper is the offline stub unless a test builds its own.
    env: { AGENT: 'stub' },
    // Chance starts from TEST_SEED in every test.
    setupFiles: ['testing/chance.ts'],
    coverage: { provider: 'v8', include: ['packages/{shared,server,client,bot}/src/**/*.ts'], reporter: ['text-summary', 'json-summary', 'html'] },
    projects: [
      { extends: true, test: { name: 'tests', include: ['packages/{shared,server,client}/test/**/*.test.ts', 'desktop/test/**/*.test.ts', 'testing/**/*.test.ts'], exclude: [...configDefaults.exclude, LOAD], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'load', include: [LOAD], sequence: { groupOrder: 1 } } },
    ],
  },
});
