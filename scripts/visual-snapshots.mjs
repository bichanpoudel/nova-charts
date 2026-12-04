// Visual snapshots of the terminal in both themes at desktop and mobile widths.
// Usage: node scripts/visual-snapshots.mjs [baseUrl] [outDir]   (serve the built demo first)
import { chromium } from '@playwright/test';
import { mkdirSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4173';
const out = process.argv[3] ?? 'test-results/visual';
mkdirSync(out, { recursive: true });
const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
const errors = [];
for (const theme of ['dark', 'light']) {
  for (const [label, width, height] of [['desktop', 1440, 860], ['mobile', 390, 800]]) {
    const page = await browser.newPage({ viewport: { width, height } });
    page.on('pageerror', (e) => errors.push(`${theme}/${label}: ${e.message}`));
    await page.goto(`${base}/?symbol=NYSX:ACME&interval=5m&live=0`);
    await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30000 });
    if (theme === 'light') await page.evaluate(() => window.__nova.api.getState().setPrefs({ theme: 'light' }));
    await page.waitForTimeout(400);
    await page.screenshot({ path: `${out}/visual-${theme}-${label}.png` });
    await page.close();
  }
}
await browser.close();
console.log(errors.length ? errors.join('\n') : 'visual snapshots written, no page errors');
process.exit(errors.length ? 1 : 0);
