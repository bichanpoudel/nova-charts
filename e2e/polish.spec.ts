import { expect, test, type Page } from '@playwright/test';

async function open(page: Page): Promise<void> {
  await page.goto('/?symbol=NYSX:ACME&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
}

test('quick search: best match first, recent commands on reopening, a way out when nothing matches', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('line');
  await expect(page.getByTestId('palette-row').first()).toHaveAttribute('data-key', 'cmd:st-line');
  await page.keyboard.press('Enter');
  await page.keyboard.press('Control+k');
  await expect(page.getByRole('group', { name: 'Recent' }).getByTestId('palette-row')).toHaveText(['Chart type: Line']);
  await page.getByTestId('palette-input').fill('zzqqx');
  await expect(page.getByTestId('palette-empty')).toContainText('Nothing matches “zzqqx”');
});

test('indicators dialog: finds by short name, counts what is on the chart, stays inside a short window', async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await open(page);
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('indicator-search').fill('rsi');
  await expect(page.getByTestId('indicator-item').first()).toHaveAttribute('data-id', 'rsi');
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('indicators-on-chart')).toHaveText('1 on this chart');
  const list = (await page.getByRole('list', { name: 'Indicators' }).boundingBox())!;
  const dialog = (await page.getByRole('dialog').boundingBox())!;
  expect(list.y + list.height).toBeLessThanOrEqual(dialog.y + dialog.height);
});

test('the chosen date range stays marked until the chart is zoomed', async ({ page }) => {
  await open(page);
  await page.getByTestId('range-1M').click();
  await expect(page.getByTestId('range-1M')).toHaveAttribute('aria-pressed', 'true');
  await page.waitForFunction(() => window.__nova?.ready === true);
  await page.getByTestId('chart-0').hover({ position: { x: 400, y: 300 } });
  await page.mouse.wheel(0, 300);
  await expect(page.getByTestId('range-1M')).toHaveAttribute('aria-pressed', 'false');
});
