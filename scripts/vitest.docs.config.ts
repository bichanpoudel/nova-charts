import { defineConfig } from 'vitest/config';

/** `pnpm docs:gen`: regenerate docs/reference/* from the code. */
export default defineConfig({
  test: { include: ['scripts/gen-docs.test.ts'], environment: 'node' },
});
