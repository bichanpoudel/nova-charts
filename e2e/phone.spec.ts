import { expect, test, type Page } from '@playwright/test';

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  return errors;
}
const drawings = (page: Page) => page.evaluate(() => Object.values(window.__nova!.api.getState().layout.drawings ?? {}).flat().map((d) => d.type));

test.describe('phone', () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true, isMobile: true });

  test('the chart gets the full width; tools and panels open over it from the bottom bar', async ({ page }) => {
    const errors = await open(page);
    expect((await page.getByTestId('chart-0').boundingBox())!.width).toBe(390);
    await expect(page.getByTestId('left-toolbar')).toHaveCount(0);
    await expect(page.getByTestId('right-rail')).toHaveCount(0);

    await page.getByTestId('phone-panels').tap();
    await expect(page.getByTestId('watchlist')).toBeVisible();
    await page.getByRole('button', { name: 'Close watchlist' }).tap();
    await expect(page.getByTestId('right-panel')).toHaveCount(0);

    await page.getByTestId('phone-settings').tap();
    await expect(page.getByTestId('chart-settings')).toBeVisible();
    await page.getByRole('button', { name: 'Done' }).tap();
    expect(errors).toEqual([]);
  });

  test('draw a trend line by touch; its toolbar stays on screen', async ({ page }) => {
    await open(page);
    await page.getByTestId('phone-draw').tap();
    await page.getByTestId('tool-cat-lines').tap();
    // Picking a tool closes the rail, so the whole chart can be drawn on.
    await expect(page.getByTestId('left-toolbar')).toHaveCount(0);
    await page.touchscreen.tap(150, 400);
    await page.touchscreen.tap(290, 520);
    await expect.poll(() => drawings(page)).toEqual(['trend-line']);
    const box = (await page.getByTestId('drawing-toolbar').boundingBox())!;
    expect(box.x).toBeGreaterThanOrEqual(0);
    expect(box.x + box.width).toBeLessThanOrEqual(390);
  });
});

test('tool search lists every tool before anything is typed, and arrows reach the results', async ({ page }) => {
  await open(page);
  await page.getByTestId('tool-search').click();
  expect(await page.locator('[data-testid^="search-"]').count()).toBeGreaterThan(80);
  await page.keyboard.press('ArrowDown');
  await page.keyboard.press('Enter');
  expect(await page.evaluate(() => window.__nova!.api.getState().activeTool)).toBe('trend-line');
});

test('interval groups fold and unfold from the keyboard', async ({ page }) => {
  await open(page);
  await page.getByTestId('interval-menu').focus();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('interval-group-Ticks')).toBeFocused();
  await page.keyboard.press('ArrowDown');
  await expect(page.getByTestId('interval-group-Seconds')).toBeFocused();
  await page.keyboard.press('Enter');
  await expect(page.getByTestId('interval-group-Seconds')).toHaveAttribute('aria-expanded', 'true');
});

test('a crash in one panel leaves the chart running, and the panel can be reloaded', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__nova!.api.getState().setPrefs({ rightPanel: 'watchlist', watchlist: null as never }));
  await expect(page.getByTestId('error-boundary')).toContainText('The sidebar stopped working');
  await expect(page.getByTestId('chart-header')).toBeVisible();
  await page.evaluate(() => window.__nova!.api.getState().setPrefs({ watchlist: ['NOVX:BTCUSD'] }));
  await page.getByRole('button', { name: 'Reload it' }).click();
  await expect(page.getByTestId('watch-row')).toHaveCount(1);
});

test('a symbol that fails to load offers a retry', async ({ page }) => {
  await open(page);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ symbol: 'NOPE:MISSING' }));
  await expect(page.getByRole('alert')).toContainText('Couldn’t load NOPE:MISSING');
  await page.getByTestId('chart-retry').click();
  await expect(page.getByRole('alert')).toContainText('Couldn’t load NOPE:MISSING');
});
