import { configDefaults, defineConfig } from 'vitest/config';

/** The load test takes the processor, so it runs after the others, not beside them. */
const LOAD = 'packages/server/test/bots-soak.test.ts';

export default defineConfig({
  resolve: { tsconfigPaths: true },
  test: {
    testTimeout: 20000,
    // Tests never call a model: the helper is the offline stub unless a test builds its own.
    env: { AGENT: 'stub' },
    projects: [
      { extends: true, test: { name: 'tests', include: ['packages/{shared,server,client}/test/**/*.test.ts', 'desktop/test/**/*.test.ts'], exclude: [...configDefaults.exclude, LOAD], sequence: { groupOrder: 0 } } },
      { extends: true, test: { name: 'load', include: [LOAD], sequence: { groupOrder: 1 } } },
    ],
  },
});
