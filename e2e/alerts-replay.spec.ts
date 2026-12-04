import { expect, test, type Page } from '@playwright/test';

async function open(page: Page, live = 1): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?symbol=NOVX:BTCUSD&interval=1h&live=${live}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  return errors;
}

test('create a price alert, see its line, it fires on live data and deactivates', async ({ page }) => {
  const errors = await open(page);
  await page.getByTestId('alert-button').click();
  await expect(page.getByTestId('alerts-dialog')).toBeVisible();
  const last = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.last()!.close);
  // "above" a price just below the current one fires on the next tick
  await page.getByTestId('alert-condition').selectOption('above');
  await page.getByTestId('alert-price').fill(String(Math.floor(last * 0.5)));
  await page.getByTestId('alert-create').click();
  await expect(page.getByTestId('alert-row')).toHaveCount(1);
  await expect.poll(() => page.evaluate(() => window.__nova!.api.getState().prefs.alerts[0]!.active), { timeout: 15_000 }).toBe(false);
  const n = await page.evaluate(() => window.__nova!.api.getState().notices.map((x) => x.text).join('|'));
  expect(n).toMatch(/Alert:/);
  // delete it
  await page.getByRole('button', { name: 'Delete alert' }).click();
  await expect(page.getByTestId('alert-row')).toHaveCount(0);
  expect(errors).toEqual([]);
});

test('alert from the chart context menu is prefilled with the clicked price', async ({ page }) => {
  await open(page, 0);
  const box = (await page.getByTestId('chart-0').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.5, box.y + box.height * 0.4, { button: 'right' });
  await page.getByTestId('menu-add-alert').click();
  const v = Number(await page.getByTestId('alert-price').inputValue());
  expect(v).toBeGreaterThan(0);
  await page.getByTestId('alert-create').click();
  await page.keyboard.press('Escape');
  await page.screenshot({ path: 'test-results/visual/alert-line.png' });
});

test('bar replay: pick a bar, step, play, exit back to live', async ({ page }) => {
  const errors = await open(page, 0);
  const total = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  await page.getByTestId('replay-button').click();
  await expect(page.getByTestId('replay-pick')).toBeVisible();
  const box = (await page.getByTestId('chart-0').boundingBox())!;
  await page.mouse.click(box.x + box.width * 0.4, box.y + box.height * 0.5);
  await expect(page.getByTestId('replay-bar')).toBeVisible();
  const n0 = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  expect(n0).toBeLessThan(total);
  await page.getByTestId('replay-step').click();
  await expect.poll(() => page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length)).toBe(n0 + 1);
  await page.getByTestId('replay-play').click();
  await expect.poll(() => page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length), { timeout: 5000 }).toBeGreaterThan(n0 + 2);
  await page.screenshot({ path: 'test-results/visual/replay.png' });
  await page.getByTestId('replay-exit').click();
  await expect.poll(() => page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length)).toBe(total);
  expect(errors).toEqual([]);
});
