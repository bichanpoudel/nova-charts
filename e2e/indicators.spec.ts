import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, query = 'symbol=NOVX:BTCUSD&interval=1h&live=0'): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  return errors;
}

const slotIndicators = (page: Page) => page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.indicators ?? []);
const paneCount = (page: Page) => page.evaluate(() => window.__nova!.chart.paneCount());

test('add, configure, hide and remove indicators from the dialog', async ({ page }) => {
  const errors = await open(page);
  await page.getByTestId('indicators-button').click();
  const dlg = page.getByTestId('indicators-dialog');
  await expect(dlg).toBeVisible();
  expect(await dlg.getByTestId('indicator-item').count()).toBeGreaterThanOrEqual(150);

  await page.getByTestId('indicator-search').fill('relative strength');
  await dlg.locator('[data-id="rsi"]').click();
  await page.getByTestId('indicator-search').fill('bollinger bands');
  await page.getByTestId('indicator-search').press('Enter');
  await page.getByTestId('indicator-search').fill('macd');
  await dlg.locator('[data-id="macd"]').click();
  await page.keyboard.press('Escape');

  const list = await slotIndicators(page);
  expect(list.map((i) => i.type)).toEqual(['rsi', 'bollinger', 'macd']);
  expect(await paneCount(page)).toBe(3); // price + RSI + MACD
  await expect(page.getByTestId('indicator-legend')).toHaveCount(3);
  // legends show numbers once data is in
  await expect(page.locator('[data-indicator] .tabular-nums').first()).toHaveText(/\d/);

  // settings: change RSI length to 21
  const rsi = page.locator(`[data-indicator="${list[0]!.id}"]`);
  await rsi.hover();
  await rsi.getByTestId('indicator-settings-button').click();
  await page.getByTestId('indicator-input-length').fill('21');
  await page.getByTestId('indicator-settings-ok').click();
  await expect(rsi).toContainText('RSI 21');

  // undo restores 14, redo brings back 21
  await page.getByTestId('undo').click();
  await expect(rsi).toContainText('RSI 14');
  await page.getByTestId('redo').click();
  await expect(rsi).toContainText('RSI 21');

  // remove MACD: its pane goes away
  const macd = page.locator(`[data-indicator="${list[2]!.id}"]`);
  await macd.hover();
  await macd.getByTestId('indicator-remove').click();
  expect(await paneCount(page)).toBe(2);
  expect(errors).toEqual([]);
});

test('Ctrl+I opens the dialog; indicators survive reload and symbol change', async ({ page }) => {
  await open(page);
  await page.locator('body').click({ position: { x: 5, y: 300 } });
  await page.keyboard.press('Control+i');
  await expect(page.getByTestId('indicators-dialog')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    for (const t of ['ema', 'supertrend', 'ichimoku', 'stoch', 'atr', 'obv']) s.addIndicator(t);
  });
  expect(await paneCount(page)).toBe(4);
  await page.evaluate(() => window.__nova!.api.getState().save());
  await page.reload();
  await page.waitForFunction(() => window.__nova?.ready === true);
  expect((await slotIndicators(page)).length).toBe(6);
  expect(await paneCount(page)).toBe(4);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ symbol: 'NOVX:ETHUSD' }));
  await page.waitForFunction(() => window.__nova?.ready === true);
  await expect(page.getByTestId('indicator-legend')).toHaveCount(6);
  const shot = await page.getByTestId('chart-0').screenshot();
  expect(shot.byteLength).toBeGreaterThan(10_000);
  await page.screenshot({ path: 'test-results/visual/indicators.png' });
});

test('double-click the chart hides and shows indicators; chart settings apply live', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    s.addIndicator('rsi');
    s.addIndicator('ema');
  });
  const box = (await page.getByTestId('chart-0').boundingBox())!;
  expect(await paneCount(page)).toBe(2);
  await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.3);
  // cleared off the canvas: RSI pane removed, no legends, a pill to bring them back; instances untouched
  await expect.poll(() => paneCount(page)).toBe(1);
  await expect(page.getByTestId('indicator-legend')).toHaveCount(0);
  await expect(page.getByTestId('indicators-off-pill')).toHaveAttribute('aria-label', 'Show 2 hidden indicators');
  expect((await slotIndicators(page)).every((i) => !i.hidden)).toBe(true);
  await page.screenshot({ path: 'test-results/visual/clean-canvas.png' });
  await page.mouse.dblclick(box.x + box.width * 0.5, box.y + box.height * 0.3);
  await expect.poll(() => paneCount(page)).toBe(2);
  await expect(page.getByTestId('indicator-legend')).toHaveCount(2);

  // crosshair follows the pointer price (free mode) rather than snapping to the candle
  await page.evaluate(() => {
    (window as unknown as { __prices: number[] }).__prices = [];
    window.__nova!.chart.on('crosshairMove', (e) => e.price !== null && (window as unknown as { __prices: number[] }).__prices.push(e.price));
  });
  const x = box.x + box.width * 0.5;
  await page.mouse.move(x, box.y + box.height * 0.25);
  await page.mouse.move(x, box.y + box.height * 0.25 + 6);
  const prices = await page.evaluate(() => (window as unknown as { __prices: number[] }).__prices);
  expect(prices.length).toBeGreaterThanOrEqual(2);
  expect(prices[prices.length - 1]).not.toBe(prices[prices.length - 2]);

  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('chart-settings')).toBeVisible();
  await page.getByTestId('settings-tab-symbol').click();
  await page.getByRole('switch', { name: 'Show volume' }).click();
  expect(await page.evaluate(() => window.__nova!.chart.series()[1]!.options.visible)).toBe(false);
  await page.getByTestId('settings-tab-trading').click();
  await page.getByRole('radio', { name: 'Magnet' }).click();
  expect(await page.evaluate(() => window.__nova!.chart.getOptions().crosshair.mode)).toBe('magnet');
  await page.getByTestId('settings-reset').click();
  expect(await page.evaluate(() => window.__nova!.chart.getOptions().crosshair.mode)).toBe('free');
  expect(await page.evaluate(() => window.__nova!.chart.series()[1]!.options.visible)).toBe(true);
  await page.screenshot({ path: 'test-results/visual/settings.png' });
});

test('star an indicator: it appears under Favourites', async ({ page }) => {
  await open(page);
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('indicator-search').fill('supertrend');
  const row = page.getByRole('list', { name: 'Indicators' }).getByRole('listitem').first();
  await row.hover();
  await row.getByTestId('indicator-fav').click();
  await page.getByTestId('indicator-search').fill('');
  await page.getByRole('button', { name: /Favourites \(1\)/ }).click();
  await expect(page.getByTestId('indicator-item')).toHaveCount(1);
  await expect(page.getByTestId('indicator-item')).toContainText('SuperTrend');
});

test('indicator style: hide a plot and change its thickness; a hidden indicator keeps a crossed eye', async ({ page }) => {
  const errors = await open(page);
  const id = await page.evaluate(() => window.__nova!.api.getState().addIndicator('macd'));
  const row = page.locator(`[data-indicator="${id}"]`);
  await expect(row.locator('.tabular-nums')).toHaveCount(3);
  await row.hover();
  await row.getByTestId('indicator-settings-button').click();
  await page.getByTestId('indicator-tab-style').click();
  await page.getByTestId('plot-visible-signal').uncheck();
  await page.getByTestId('plot-style').first().click();
  await page.getByRole('radio', { name: '3px' }).click();
  await page.keyboard.press('Escape');
  await page.getByTestId('indicator-settings-ok').click();
  const [inst] = await slotIndicators(page);
  expect(inst!.plotHidden).toEqual({ signal: true });
  expect(Object.values(inst!.widths ?? {})).toEqual([3]);
  await expect(row.locator('.tabular-nums')).toHaveCount(2);
  // Hide the whole indicator: name dims, the crossed eye stays visible and shows it again.
  await page.evaluate((i) => window.__nova!.api.getState().updateIndicator(i, { hidden: true }), id);
  await expect(row).toHaveAttribute('data-hidden', 'true');
  await page.mouse.move(5, 5);
  await expect(row.getByTestId('indicator-show')).toBeVisible();
  await row.getByTestId('indicator-show').click();
  await expect(row).not.toHaveAttribute('data-hidden', 'true');
  expect(errors).toEqual([]);
});

test('indicator templates: save the current set and apply it to another chart', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    s.addIndicator('rsi', { length: 21 });
    s.addIndicator('ema');
  });
  await page.getByTestId('templates-menu').click();
  await page.getByTestId('save-indicator-template').click();
  await page.getByRole('textbox', { name: 'Template name' }).fill('Momentum');
  await page.getByTestId('app-dialog-ok').click();
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ indicators: [] }));
  expect(await slotIndicators(page)).toHaveLength(0);
  await page.getByTestId('templates-menu').click();
  await page.getByTestId('indicator-template').filter({ hasText: 'Momentum' }).click();
  const list = await slotIndicators(page);
  expect(list.map((i) => i.type)).toEqual(['rsi', 'ema']);
  expect(list[0]!.inputs).toMatchObject({ length: 21 });
  expect(new Set(list.map((i) => i.id)).size).toBe(2);
  expect(errors).toEqual([]);
});

test('toolbar Hide and Remove menus act on indicators too', async ({ page }) => {
  const errors = await open(page);
  await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    s.addIndicator('rsi');
    s.addIndicator('ema');
  });
  await page.getByTestId('action-hide').click();
  await page.getByTestId('hide-indicators').click();
  await expect(page.getByTestId('indicators-off-pill')).toBeVisible();
  await page.getByTestId('action-hide').click();
  await page.getByTestId('hide-indicators').click();
  await expect(page.getByTestId('indicators-off-pill')).toHaveCount(0);
  await page.getByTestId('action-remove').click();
  await page.getByTestId('remove-indicators').click();
  await page.getByTestId('app-dialog-ok').click();
  expect(await slotIndicators(page)).toHaveLength(0);
  await page.getByTestId('undo').click();
  expect(await slotIndicators(page)).toHaveLength(2);
  expect(errors).toEqual([]);
});
