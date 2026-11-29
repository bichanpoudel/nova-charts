import { defineConfig } from '@playwright/test';

/**
 * Uses the locally installed Chrome (channel) so no browser download is needed.
 * Set PW_CHANNEL=msedge or PW_CHANNEL= (empty, bundled Chromium) to override.
 */
const channel = process.env['PW_CHANNEL'] ?? 'chrome';

export default defineConfig({
  testDir: 'e2e',
  timeout: 90_000,
  fullyParallel: false,
  workers: 1,
  reporter: [['list']],
  use: {
    baseURL: 'http://localhost:4180',
    ...(channel ? { channel } : {}),
    viewport: { width: 1440, height: 900 },
    deviceScaleFactor: 1,
  },
  webServer: {
    command: 'node node_modules/vite/bin/vite.js build apps/demo && node node_modules/vite/bin/vite.js preview apps/demo --port 4180 --strictPort',
    url: 'http://localhost:4180',
    // Always build fresh: reusing a stale server silently tests old code.
    reuseExistingServer: false,
    timeout: 180_000,
  },
});
