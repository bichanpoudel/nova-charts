import { expect, test, type Page } from '@playwright/test';

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  return errors;
}

test('indicator panes: move up/down (persisted order), maximize/restore; legend collapse', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    for (const t of ['rsi', 'macd', 'ema', 'sma']) s.addIndicator(t);
  });
  const order = () => page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.indicators!.map((i) => i.type));
  const macd = page.locator('[data-indicator]').filter({ hasText: 'MACD' });
  await macd.hover();
  await macd.getByTestId('pane-up').click();
  await expect.poll(order).toEqual(['macd', 'rsi', 'ema', 'sma']);
  // MACD's pane is now directly under the price pane
  const top = await page.evaluate(() => {
    const m = window.__nova!.indicators!;
    return m.legend(null).filter((r) => !r.overlay).sort((a, b) => a.paneIndex - b.paneIndex)[0]!.title;
  });
  expect(top).toMatch(/^MACD/);
  // maximize: the MACD pane takes most of the height
  await macd.hover();
  await macd.getByTestId('pane-max').click();
  const ratio = () => page.evaluate(() => window.__nova!.chart.pane(1)!.height / window.__nova!.chart.pane(0)!.height);
  await expect.poll(ratio).toBeGreaterThan(3);
  await macd.hover();
  await macd.getByTestId('pane-max').click();
  await expect.poll(ratio).toBeLessThan(1);
  // collapse the overlay legend (EMA + SMA)
  await page.getByTestId('legend-collapse').click();
  await expect(page.locator('[data-indicator]').filter({ hasText: /^EMA/ })).toHaveCount(0);
  await expect(page.getByTestId('legend-collapse')).toContainText('2 indicators');
  await page.getByTestId('legend-collapse').click();
  await expect(page.locator('[data-indicator]').filter({ hasText: /^EMA/ })).toHaveCount(1);
  expect(errors).toEqual([]);
});

test('watchlist: open, seeded with live quotes, switch symbol, add and remove', async ({ page }) => {
  const errors = await open(page);
  await page.keyboard.press('Alt+w');
  const wl = page.getByTestId('watchlist');
  await expect(wl).toBeVisible();
  await expect.poll(() => wl.getByTestId('watch-row').count()).toBeGreaterThan(2);
  await expect(wl.getByTestId('watch-row').first()).toContainText(/\d/);
  const second = wl.getByTestId('watch-row').nth(1);
  const sym = await second.getAttribute('data-symbol');
  await second.click();
  await expect.poll(() => page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.symbol)).toBe(sym);
  const n = await wl.getByTestId('watch-row').count();
  await second.hover();
  await second.getByRole('button', { name: /Remove/ }).click();
  await expect(wl.getByTestId('watch-row')).toHaveCount(n - 1);
  await page.getByTestId('watch-add').click();
  await page.getByTestId('watch-search').fill(sym!.split(':').pop()!);
  await page.getByTestId('watch-search').press('Enter');
  await expect(wl.getByTestId('watch-row')).toHaveCount(n);
  await page.screenshot({ path: 'test-results/visual/watchlist.png' });
  expect(errors).toEqual([]);
});

test('right sidebar: top-right button shows the rail, panels switch, events, volume and toolbar toggles', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NYSX:ACME&interval=1D&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  // Rail shown by default with no panel open; the rail's chevron hides it and the edge tab brings it back.
  await expect(page.getByTestId('right-rail')).toBeVisible();
  await expect(page.getByTestId('right-panel')).toHaveCount(0);
  await page.getByTestId('hide-right-sidebar').click();
  await expect(page.getByTestId('right-rail')).toHaveCount(0);
  await page.getByTestId('toggle-right-sidebar').click();
  await page.getByTestId('rail-watchlist').click();
  await expect(page.getByTestId('watchlist')).toBeVisible();
  for (const id of ['alerts', 'data', 'analyzer', 'scripts', 'events'] as const) {
    await page.getByTestId(`rail-${id}`).click();
    await expect(page.getByTestId('right-panel')).toHaveAttribute('data-panel', id);
  }
  // Clicking the open panel's icon collapses to the rail.
  await page.getByTestId('rail-events').click();
  await expect(page.getByTestId('right-panel')).toHaveCount(0);
  await expect(page.getByTestId('right-rail')).toBeVisible();
  // News and events: markers along the chart bottom with a hover card, and the panel list.
  const marker = page.getByTestId('event-marker').first();
  await expect(marker).toBeVisible();
  await marker.hover();
  await expect(page.getByTestId('event-card')).toBeVisible();
  await page.getByTestId('rail-events').click();
  expect(await page.getByTestId('events-panel-row').count()).toBeGreaterThan(3);
  // Volume legend row hides and shows volume.
  const vol = page.getByTestId('volume-legend');
  await vol.hover();
  await page.getByTestId('volume-toggle').click();
  await expect(vol).toHaveAttribute('data-hidden', 'true');
  expect(await page.evaluate(() => window.__nova!.api.getState().prefs.chart.showVolume)).toBe(false);
  await page.getByTestId('volume-toggle').click();
  await expect(vol).not.toHaveAttribute('data-hidden', 'true');
  // Drawing toolbar hides and comes back.
  await page.getByTestId('toggle-left-toolbar').click();
  await expect(page.getByTestId('left-toolbar')).toHaveCount(0);
  await page.getByTestId('toggle-left-toolbar').click();
  await expect(page.getByTestId('left-toolbar')).toBeVisible();
  // Market status card.
  await page.getByTestId('market-status').hover();
  // Right after another tooltip, Radix ignores the first pointer move; a real mouse sends many.
  await page.getByTestId('market-status').hover({ position: { x: 8, y: 8 } });
  await expect(page.getByTestId('market-status-card')).toContainText(/Market|market/);
  expect(errors).toEqual([]);
});

test('sidebar Papaya Script and Data window panels', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  // Papaya: the example compiles as you type, Apply saves it and puts it on the chart.
  await page.getByTestId('rail-scripts').click();
  await expect(page.getByTestId('script-status')).toContainText('Compiled');
  await expect(page.getByTestId('script-row')).toHaveCount(0);
  await page.getByTestId('script-apply').click();
  await expect(page.getByTestId('script-row')).toHaveCount(1);
  await expect(page.getByTestId('script-row')).toContainText('On chart');
  const types = await page.evaluate(() => (window.__nova!.api.getState().layout.charts[0]!.indicators ?? []).map((i) => i.type));
  expect(types.some((t) => t.startsWith('papaya:'))).toBe(true);
  // A broken script shows its error and hides Apply.
  await page.getByTestId('script-source').fill('indicator("x" plot(');
  await expect(page.getByTestId('script-status')).not.toContainText('Compiled');
  await expect(page.getByTestId('script-apply')).toHaveCount(0);
  // Data window: OHLC for the bar under the cursor, plus the script's values.
  await page.getByTestId('rail-data').click();
  const panel = page.getByTestId('data-panel');
  await expect(panel).toContainText('Last bar');
  const b = (await page.locator('[data-testid="chart-0"]').boundingBox())!;
  await page.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.3);
  await expect(panel).toContainText('Under the cursor');
  await expect(panel).toContainText('Close');
  await expect(panel.getByTestId('data-indicator')).toHaveCount(1);
  // The eye in "My indicators" takes the saved script off the chart again.
  await page.getByTestId('rail-scripts').click();
  await page.getByTestId('script-add').click();
  await expect(page.getByTestId('script-row')).toContainText('Not on chart');
  expect(errors).toEqual([]);
});

test('Measure and zoom rail buttons show a pressed state while armed and clear on Escape', async ({ page }) => {
  const errors = await open(page);
  const measure = page.getByTestId('action-measure');
  await expect(measure).toHaveAttribute('aria-pressed', 'false');
  await measure.click();
  await expect(measure).toHaveAttribute('aria-pressed', 'true');
  await page.keyboard.press('Escape');
  await expect(measure).toHaveAttribute('aria-pressed', 'false');
  await measure.click();
  await measure.click(); // clicking again cancels
  await expect(measure).toHaveAttribute('aria-pressed', 'false');
  await page.getByTestId('action-zoom').click();
  await expect(page.getByTestId('action-zoom')).toHaveAttribute('aria-pressed', 'true');
  expect(errors).toEqual([]);
});

test('Chart Analyzer panel: smart analysis, indicator toggles and chart style', async ({ page }) => {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  await page.getByTestId('rail-analyzer').click();
  await expect(page.getByTestId('analyzer-panel')).toBeVisible();
  const types = (): Promise<string[]> => page.evaluate(() => (window.__nova!.api.getState().layout.charts[0]!.indicators ?? []).map((i) => i.type));
  await page.getByTestId('analyzer-ichimoku').click();
  expect(await types()).toContain('ichimoku');
  await page.getByTestId('analyzer-ichimoku').click();
  expect(await types()).not.toContain('ichimoku');
  await page.getByTestId('analyzer-renko').click();
  expect(await page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.style)).toBe('renko');
  await page.getByTestId('analyzer-renko').click();
  expect(await page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.style)).toBe('candles');
  expect(errors).toEqual([]);
});

test('object tree is gone; left rail buttons are at least 32px with 22px+ icons', async ({ page }) => {
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  await expect(page.getByTestId('rail-objects')).toHaveCount(0);
  const btn = (await page.getByTestId('action-measure').boundingBox())!;
  expect(btn.height).toBeGreaterThanOrEqual(32);
  const icon = (await page.getByTestId('action-measure').locator('svg').boundingBox())!;
  expect(icon.width).toBeGreaterThanOrEqual(22);
});

test('colour themes change the accent and persist in preferences', async ({ page }) => {
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  const accent = (): Promise<string> => page.evaluate(() => getComputedStyle(document.documentElement).getPropertyValue('--nv-accent').trim());
  const before = await accent();
  await page.evaluate(() => window.__nova!.api.getState().setUi({ settingsOpen: true }));
  await page.getByTestId('settings-tab-theme').click();
  await page.getByTestId('color-theme-mono').click();
  await expect.poll(accent).not.toBe(before);
  expect(await page.evaluate(() => window.__nova!.api.getState().prefs.colorTheme)).toBe('mono');
  await page.getByTestId('color-theme-blue').click();
  await expect.poll(accent).toBe(before);
});
