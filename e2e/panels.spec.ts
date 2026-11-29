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
  await page.screenshot({ path: 'audit/visual-watchlist.png' });
  expect(errors).toEqual([]);
});
