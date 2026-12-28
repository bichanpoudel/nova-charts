import { defineConfig } from 'vitest/config';

/** `pnpm exec vitest run -c scripts/vitest.bench.config.ts`: engine benchmarks (Node, no real canvas). */
export default defineConfig({
  test: { include: ['scripts/bench/*.bench.ts'], environment: 'node', testTimeout: 600_000, fileParallelism: false },
});
