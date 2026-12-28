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

test('a date range waits for its own bars, and a second click returns to it', async ({ page }) => {
  await page.goto('/?symbol=NYSX:ACME&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  const days = (): Promise<number> =>
    page.evaluate(() => {
      const c = window.__nova!.chart;
      const { from, to } = c.timeScale().visibleBars();
      const t = c.mainSeries()!.store.time;
      // The bar at the left edge is only partly in view and can be from the session before.
      return (t[to]! - t[from + 1]!) / 86_400_000;
    });
  for (const [id, interval, span] of [['5D', '5m', 5], ['1D', '1m', 1], ['1M', '30m', 30]] as const) {
    await page.getByTestId(`range-${id}`).click();
    await expect.poll(() => page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.interval)).toBe(interval);
    await expect.poll(days, { message: id }).toBeLessThanOrEqual(span + 0.01);
    // Weekends and closed hours can shorten the first day, never most of the range.
    await expect.poll(days, { message: id }).toBeGreaterThan(span * 0.2);
  }
  await page.evaluate(() => window.__nova!.chart.timeScale().fitContent());
  await page.getByTestId('range-1M').click();
  await expect.poll(days).toBeLessThanOrEqual(30.01);
});

test('compare overlays reload when the interval changes', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ compare: ['NOVX:ETHUSD'] }));
  const step = (): Promise<number> =>
    page.evaluate(() => {
      const s = window.__nova!.chart.pane(0)!.series.find((x) => x.options.title === 'ETHUSD')?.store;
      return s && s.length > 1 ? s.time[s.length - 1]! - s.time[s.length - 2]! : 0;
    });
  await expect.poll(step).toBe(60_000);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ interval: '1h' }));
  await expect.poll(step).toBe(3_600_000);
});

test('a date range picked while a new symbol loads is applied to that symbol', async ({ page }) => {
  await open(page);
  // The chart already holds enough 1m bars for 1D: only the symbol tells them apart. A day of a stock is
  // far fewer bars than a day of crypto, so a view set on the old bars shows several sessions.
  await page.getByTestId('range-1D').click();
  await page.waitForTimeout(500);
  await page.evaluate(() => {
    const a = window.__nova!.adapter;
    const get = a.getBars.bind(a);
    a.getBars = async (s, ...rest) => {
      if (s.ticker.includes('ACME')) await new Promise((r) => setTimeout(r, 1500));
      return get(s, ...rest);
    };
    window.__nova!.api.getState().updateChart({ symbol: 'NYSX:ACME' });
  });
  await page.getByTestId('range-1D').click();
  await page.waitForFunction(() => window.__nova!.ready);
  await expect
    .poll(() =>
      page.evaluate(() => {
        const c = window.__nova!.chart;
        const { from, to } = c.timeScale().visibleBars();
        const t = c.mainSeries()!.store.time;
        return (t[to]! - t[from + 1]!) / 86_400_000;
      }),
    )
    .toBeLessThanOrEqual(1.01);
});

test('a compare overlay that fails to reload does not keep the old interval’s bars', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ compare: ['NOVX:ETHUSD'] }));
  const bars = (): Promise<number> => page.evaluate(() => window.__nova!.chart.pane(0)!.series.find((x) => x.options.title === 'ETHUSD')?.store.length ?? 0);
  await expect.poll(bars).toBeGreaterThan(0);
  await page.evaluate(() => {
    const a = window.__nova!.adapter;
    const get = a.getBars.bind(a);
    a.getBars = async (s, ...rest) => {
      if (s.ticker.includes('ETH')) throw new Error('offline');
      return get(s, ...rest);
    };
    window.__nova!.api.getState().updateChart({ interval: '1h' });
  });
  await expect.poll(bars).toBe(0);
  await expect(page.getByTestId('toast')).toContainText('Could not load NOVX:ETHUSD');
});

test('a dialog closed before its download failed tries again when reopened', async ({ page }) => {
  let fail: () => void = () => {};
  const failed = new Promise<void>((r) => (fail = r));
  await page.route(/assets\/ChartSettings-.*\.js$/, async (r) => {
    await failed;
    await r.abort();
  });
  await open(page);
  await page.getByTestId('settings-button').click();
  await page.keyboard.press('Escape');
  fail();
  await page.waitForTimeout(500);
  await page.unroute(/assets\/ChartSettings-.*\.js$/);
  await page.getByTestId('settings-button').click();
  await expect(page.getByTestId('chart-settings')).toBeVisible();
});
