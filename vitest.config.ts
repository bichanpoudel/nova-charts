import { defineConfig } from 'vitest/config';

export default defineConfig({
  test: {
    include: ['packages/*/src/**/*.test.ts', 'scripts/checks/*.test.ts'],
    environment: 'node',
  },
});
