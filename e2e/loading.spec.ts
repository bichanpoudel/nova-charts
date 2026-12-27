import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, query = 'live=0'): Promise<void> {
  await page.goto(`/?symbol=NOVX:BTCUSD&interval=1m&${query}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
}

test('typing right after a shortcut is kept while the dialog downloads', async ({ page }) => {
  await page.route(/assets\/(IndicatorDialogs|SymbolSearch)-.*\.js$/, async (r) => {
    await new Promise((d) => setTimeout(d, 1500));
    await r.continue();
  });
  await open(page);
  await page.keyboard.press('Control+i');
  await page.keyboard.type('rsix');
  await page.keyboard.press('Backspace');
  await expect(page.getByTestId('indicator-search')).toHaveValue('rsi');
  await expect(page.getByTestId('indicator-search')).toBeFocused();
  await page.keyboard.press('Escape');
  await expect(page.getByTestId('indicators-dialog')).toHaveCount(0);
});

test('type-to-search keeps every letter while symbol search downloads', async ({ page }) => {
  await page.route(/assets\/SymbolSearch-.*\.js$/, async (r) => {
    await new Promise((d) => setTimeout(d, 1500));
    await r.continue();
  });
  await open(page);
  await page.keyboard.type('eur');
  await expect(page.locator('[role="dialog"] input').first()).toHaveValue('Eur');
});

test('a dialog that fails to download can be retried', async ({ page }) => {
  await page.route(/assets\/ChartSettings-.*\.js$/, (r) => r.abort());
  await open(page);
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('part-error')).toContainText('did not load');
  await page.unroute(/assets\/ChartSettings-.*\.js$/);
  await page.getByTestId('part-retry').click();
  await expect(page.getByTestId('chart-settings')).toBeVisible();
});

test('alerts fire without the alerts dialog', async ({ page }) => {
  await page.route(/assets\/AlertsDialog-.*\.js$/, (r) => r.abort());
  await open(page, 'live=1');
  await page.evaluate(() => window.__nova!.api.getState().setPrefs({ alertSound: false, alerts: [{ id: 'a', symbol: 'NOVX:BTCUSD', condition: 'above', price: 0.01, once: true, active: true, message: 'hello', createdAt: 0 }] }));
  await expect(page.getByTestId('toast')).toContainText('Alert: hello');
});

test('a chart switched to Heikin Ashi keeps Heikin Ashi bars on live ticks', async ({ page }) => {
  await open(page, 'live=1');
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ style: 'heikin-ashi' }));
  await page.waitForTimeout(1500);
  const [open0, want] = await page.evaluate(() => {
    const s = window.__nova!.chart.mainSeries()!.store;
    const n = s.length - 1;
    return [s.open[n]!, (s.open[n - 1]! + s.close[n - 1]!) / 2];
  });
  expect(open0).toBeCloseTo(want!, 4);
});
