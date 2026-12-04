import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, query = 'live=0'): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  expect(errors).toEqual([]);
}

const slot = (page: Page) => page.evaluate(() => {
  const s = window.__nova!.api.getState();
  return s.layout.charts[s.layout.active]!;
});

const waitReady = (page: Page) => page.waitForFunction(() => window.__nova?.ready === true);

test('symbol search: button, typing and keyboard selection', async ({ page }) => {
  await open(page);
  await page.getByTestId('symbol-button').click();
  const input = page.getByTestId('symbol-search-input');
  await expect(input).toBeFocused();
  await input.fill('eurusd');
  const results = page.getByRole('listbox', { name: 'Results' }).getByRole('option');
  await expect(results.first()).toContainText('EURUSD');
  await page.keyboard.press('Enter');
  await waitReady(page);
  expect((await slot(page)).symbol).toBe('FXSIM:EURUSD');
  await expect(page.getByTestId('chart-header')).toContainText('EURUSD');

  // Filters: crypto tab only shows crypto rows.
  await page.keyboard.press('/');
  await page.getByRole('tab', { name: 'Crypto' }).click();
  await expect(results.first()).toContainText('crypto');
  await page.keyboard.press('Escape');

  // Typing a letter on the chart opens search pre-filled.
  await page.locator('[data-testid="chart-0"]').click({ position: { x: 300, y: 300 } });
  await page.keyboard.press('a');
  await expect(page.getByTestId('symbol-search-input')).toHaveValue('A');
  await page.getByTestId('symbol-search-input').fill('acme');
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('ArrowUp');
  await page.keyboard.press('Enter');
  await waitReady(page);
  expect((await slot(page)).symbol).toBe('NYSX:ACME');
  // Recent symbols appear when the query is empty.
  await page.keyboard.press('/');
  await expect(page.getByText('Recent')).toBeVisible();
});

test('interval dropdown, favourite star and type-a-number box', async ({ page }) => {
  await open(page);
  await page.getByTestId('interval-menu').click();
  await page.getByTestId('interval-2h').click();
  await waitReady(page);
  expect((await slot(page)).interval).toBe('2h');
  // Star 2 hours: it appears in the favourites strip.
  await page.getByTestId('interval-menu').click();
  await page.getByRole('button', { name: 'Add 2h to favourites' }).click();
  await page.keyboard.press('Escape');
  await expect(page.getByRole('group', { name: 'Favourite intervals' }).getByRole('button', { name: '2h' })).toBeVisible();

  // Rarely used groups start folded and open on click.
  await page.getByTestId('interval-menu').click();
  await expect(page.getByTestId('interval-1s')).toHaveCount(0);
  await page.getByTestId('interval-group-Seconds').click();
  await expect(page.getByTestId('interval-1s')).toBeVisible();
  await page.keyboard.press('Escape');

  await page.locator('[data-testid="chart-0"]').click({ position: { x: 300, y: 300 } });
  await page.keyboard.press('1');
  await page.keyboard.press('5');
  await expect(page.getByTestId('interval-box')).toHaveValue('15');
  await page.keyboard.press('Enter');
  await waitReady(page);
  expect((await slot(page)).interval).toBe('15m');
});

test('chart type dropdown swaps the icon and renders transforms', async ({ page }) => {
  await open(page);
  for (const [id, label] of [
    ['renko', 'Renko'],
    ['heikin-ashi', 'Heikin Ashi'],
    ['kagi', 'Kagi'],
    ['pnf', 'Point & figure'],
    ['line-break', 'Line break'],
    ['range', 'Range'],
    ['hlc-area', 'HLC area'],
    ['volume-candles', 'Volume candles'],
  ] as const) {
    await page.getByTestId('chart-type-menu').click();
    await page.getByTestId(`chart-type-${id}`).click();
    await expect(page.getByTestId('chart-type-menu')).toHaveAttribute('aria-label', `Chart type: ${label}`);
    const n = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
    expect(n, id).toBeGreaterThan(3);
  }
  // A type that needs trade data explains itself.
  await page.getByTestId('chart-type-menu').click();
  await page.getByTestId('chart-type-footprint').click();
  await expect(page.getByText('needs trade-level (order-flow) data')).toBeVisible();
});

test('undo and redo across chart changes', async ({ page }) => {
  await open(page);
  const before = await slot(page);
  await page.getByTestId('interval-menu').click();
  await page.getByTestId('interval-4h').click();
  await page.getByTestId('chart-type-menu').click();
  await page.getByTestId('chart-type-line').click();
  await page.getByTestId('undo').click();
  expect((await slot(page)).style).toBe(before.style);
  await page.keyboard.press('Control+z');
  expect((await slot(page)).interval).toBe(before.interval);
  await page.keyboard.press('Control+y');
  expect((await slot(page)).interval).toBe('4h');
  await page.getByTestId('redo').click();
  expect((await slot(page)).style).toBe('line');
});

test('save, rename, reload and reopen a layout', async ({ page }) => {
  await open(page);
  // Rename from the layout menu: a "Rename chart layout" dialog.
  await page.getByTestId('layout-menu').click();
  await page.getByRole('menuitem', { name: 'Rename…' }).click();
  await expect(page.getByTestId('app-dialog')).toContainText('New layout name');
  await page.getByRole('textbox', { name: 'New layout name' }).fill('Swing setup');
  await page.getByRole('button', { name: 'Rename' }).click();
  await page.getByTestId('interval-menu').click();
  await page.getByTestId('interval-1D').click();
  await waitReady(page);
  await page.locator('[data-testid="chart-0"]').click({ position: { x: 300, y: 300 } });
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-status')).toHaveText('Saved');
  await page.reload();
  await waitReady(page);
  await expect(page.getByTestId('layout-name')).toHaveText('Swing setup');
  expect((await slot(page)).interval).toBe('1D');
  // Open dialog lists it with a thumbnail.
  await page.keyboard.press('.');
  await expect(page.getByTestId('layout-list')).toContainText('Swing setup');
  await expect(page.getByTestId('layout-list').locator('img')).toHaveCount(1);
});

test('layout grid shows several charts and the active one drives the toolbar', async ({ page }) => {
  await open(page);
  await page.getByTestId('grid-menu').click();
  await page.getByRole('menuitem', { name: '4 charts' }).click();
  await expect(page.locator('[data-testid^="chart-"][data-testid$="0"], [data-testid="chart-3"]')).toHaveCount(2);
  await page.locator('[data-testid="chart-2"]').click({ position: { x: 200, y: 150 } });
  await expect(page.locator('[data-testid="chart-2"]')).toHaveAttribute('data-active', 'true');
  await page.getByTestId('interval-menu').click();
  await page.getByTestId('interval-1W').click();
  const charts = await page.evaluate(() => window.__nova!.api.getState().layout.charts.map((c) => c.interval));
  expect(charts[2]).toBe('1W');
  expect(charts[0]).not.toBe('1W');
});

test('command palette runs commands', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('logarithmic');
  await page.keyboard.press('Enter');
  expect((await slot(page)).scaleMode).toBe('log');
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('kagi');
  await page.keyboard.press('Enter');
  expect((await slot(page)).style).toBe('kagi');
});

test('range buttons pick interval and span; ETH shading for equities', async ({ page }) => {
  await open(page, 'symbol=NYSX:ACME&interval=1h&live=0');
  await page.getByTestId('range-5D').click();
  await waitReady(page);
  expect((await slot(page)).interval).toBe('5m');
  await expect(page.getByTestId('session-extended')).toBeEnabled();
  const regular = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  await page.getByTestId('session-extended').click();
  await waitReady(page);
  expect((await slot(page)).extendedHours).toBe(true);
  await page.waitForTimeout(200);
  const extended = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  expect(extended).toBeGreaterThanOrEqual(regular);
  // Crypto has no extended session.
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ symbol: 'NOVX:BTCUSD', extendedHours: false }));
  await waitReady(page);
  await expect(page.getByTestId('session-extended')).toBeDisabled();
  await expect(page.getByTestId('market-status')).toHaveAttribute('aria-label', /24\/7/);
});

test('compare adds an overlay in percent mode; context menu on the price axis', async ({ page }) => {
  await open(page);
  await page.getByRole('button', { name: 'Compare or add symbol' }).click();
  await page.getByTestId('symbol-search-input').fill('ethusd');
  await page.keyboard.press('Enter');
  const s = await slot(page);
  expect(s.compare).toEqual(['NOVX:ETHUSD']);
  expect(s.scaleMode).toBe('percent');
  await expect(page.getByTestId('chart-header')).toContainText('ETHUSD');

  const box = (await page.locator('[data-testid="chart-0"]').boundingBox())!;
  await page.mouse.click(box.x + box.width - 25, box.y + box.height / 2, { button: 'right' });
  await page.getByRole('menuitem', { name: 'Logarithmic' }).click();
  expect((await slot(page)).scaleMode).toBe('log');
});

test('go to date scrolls history into view', async ({ page }) => {
  await open(page, 'interval=1h&live=0');
  await page.getByTestId('goto-date-button').click();
  const target = new Date(Date.now() - 30 * 86_400_000).toISOString().slice(0, 10);
  await page.getByTestId('goto-date').fill(target);
  await page.getByRole('button', { name: 'Go to date', exact: true }).last().click();
  await page.waitForTimeout(300);
  const visible = await page.evaluate(() => window.__nova!.chart.timeScale().getVisibleTimeRange());
  const t = Date.parse(`${target}T12:00:00Z`);
  expect(visible!.from).toBeLessThan(t + 86_400_000);
  expect(visible!.to).toBeGreaterThan(t - 86_400_000);
});

test('snapshot download, fullscreen and theme', async ({ page }) => {
  await open(page);
  await page.getByTestId('snapshot-menu').click();
  const [download] = await Promise.all([page.waitForEvent('download'), page.getByRole('menuitem', { name: 'Download image' }).click()]);
  expect(download.suggestedFilename()).toMatch(/BTCUSD_1m_.*\.png$/);

  await page.locator('[data-testid="chart-0"]').click({ position: { x: 300, y: 300 } });
  await page.keyboard.press('Shift+F');
  await expect(page.getByRole('button', { name: 'Exit fullscreen' })).toBeVisible();
  await page.keyboard.press('Shift+F');
  await expect(page.getByRole('button', { name: 'Fullscreen' })).toBeVisible();

  await page.getByTestId('theme-toggle').click();
  expect(await page.evaluate(() => document.documentElement.dataset['theme'])).toBe('light');
});

test('mobile width collapses the top bar into a More menu', async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 800 });
  await open(page);
  await expect(page.getByTestId('more-menu')).toBeVisible();
  const overflow = await page.getByTestId('topbar').evaluate((el) => el.scrollWidth - el.clientWidth);
  expect(overflow).toBeLessThanOrEqual(1);
  await page.getByTestId('more-menu').click();
  await expect(page.getByRole('menuitem', { name: /Quick search/ })).toBeVisible();
});
