// Click through every control in the demo and save screenshots to audit/.
// Usage: node scripts/audit-ui.mjs [baseUrl]   (start `pnpm preview` or `pnpm dev` first)
import { chromium } from '@playwright/test';
import { mkdirSync, writeFileSync } from 'node:fs';

const base = process.argv[2] ?? 'http://localhost:4173';
const outDir = 'audit';
mkdirSync(outDir, { recursive: true });
const log = [];
const errors = [];

const browser = await chromium.launch({ channel: process.env.PW_CHANNEL ?? 'chrome' });
async function session(width, height, name) {
  const page = await browser.newPage({ viewport: { width, height } });
  page.on('pageerror', (e) => errors.push(`[${name}] pageerror: ${e.message}`));
  page.on('console', (m) => m.type() === 'error' && errors.push(`[${name}] console: ${m.text()}`));
  await page.goto(`${base}/?bars=5000&live=0`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30000 });
  return page;
}
const shot = async (page, file) => {
  await page.waitForTimeout(80);
  await page.screenshot({ path: `${outDir}/${file}.png` });
  log.push(`screenshot ${file}.png`);
};

const page = await session(1440, 900, 'desktop');
await shot(page, '00-initial-desktop');

// Every button in the toolbar and status bar.
const buttons = page.locator('header button, footer button');
const count = await buttons.count();
for (let i = 0; i < count; i++) {
  const b = buttons.nth(i);
  const label = ((await b.getAttribute('aria-label')) || (await b.innerText())).trim().replace(/\s+/g, ' ');
  if (/^bench/i.test(label)) continue; // benchmark buttons are long-running; covered by perf tests
  try {
    await b.click({ timeout: 2000 });
    log.push(`clicked button "${label}"`);
  } catch (e) {
    log.push(`FAILED to click button "${label}": ${e.message.split('\n')[0]}`);
  }
}
await shot(page, '01-after-all-buttons');

// Every option of every select.
const selects = page.locator('header select');
const nSel = await selects.count();
for (let i = 0; i < nSel; i++) {
  const s = selects.nth(i);
  const label = await s.getAttribute('aria-label');
  const values = await s.locator('option').evaluateAll((os) => os.map((o) => o.value));
  for (const v of values) {
    await s.selectOption(v);
    await page.waitForFunction(() => window.__nova?.ready === true);
  }
  log.push(`select "${label}": cycled ${values.length} options`);
  await shot(page, `02-select-${String(i).padStart(2, '0')}-${(label ?? 'x').replace(/\W+/g, '-').toLowerCase()}`);
}

// Chart interactions.
const box = await page.locator('.chart-host').boundingBox();
const cx = box.x + box.width / 2;
const cy = box.y + box.height / 2;
await page.mouse.move(cx, cy);
await shot(page, '03-crosshair');
await page.mouse.wheel(0, -400);
await shot(page, '04-wheel-zoom-in');
await page.mouse.down();
await page.mouse.move(cx + 300, cy, { steps: 10 });
await page.mouse.up();
await shot(page, '05-dragged');
await page.mouse.click(cx, cy, { button: 'right' });
await shot(page, '06-right-click');
await page.keyboard.press('/');
await shot(page, '07-slash-key');
await page.keyboard.press('Control+k');
await shot(page, '08-ctrl-k');

// Mobile width.
const mobile = await session(390, 844, 'mobile');
await shot(mobile, '09-mobile');

writeFileSync(`${outDir}/ui-click-log.txt`, [...log, '', 'ERRORS:', ...(errors.length ? errors : ['none'])].join('\n'));
console.log(log.join('\n'));
console.log(`errors: ${errors.length}`);
await browser.close();
