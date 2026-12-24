import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/{shared,server,client}/test/**/*.test.ts', 'desktop/test/**/*.test.ts'],
    testTimeout: 20000,
    // Tests never call a model: the helper is the offline stub unless a test builds its own.
    env: { AGENT: 'stub' },
  },
});
