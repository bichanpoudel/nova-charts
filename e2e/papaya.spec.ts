import { expect, test, type Page } from '@playwright/test';

async function open(page: Page): Promise<string[]> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto('/?symbol=NOVX:BTCUSD&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  return errors;
}

const RSI = `//@version=5
indicator("Papaya RSI", shorttitle="PRSI")
len = input.int(14, "Length")
r = ta.rsi(close, len)
plot(r, "RSI", color=color.purple)
hline(70)
hline(30)
`;

test('write a script, see errors, autocomplete, add it to the chart and edit it live', async ({ page }) => {
  const errors = await open(page);
  await page.getByTestId('papaya-tab').click();
  const editor = page.getByTestId('papaya-editor');
  await expect(editor).toBeVisible();
  await expect(page.getByTestId('papaya-status')).toContainText('Compiles');

  const src = page.getByTestId('papaya-source');
  // a syntax error is reported with its line
  await src.fill('indicator("x")\nplot(ta.nosuch(close))');
  await expect(page.getByTestId('papaya-error')).toContainText('Line 2');
  await expect(page.getByTestId('papaya-error')).toContainText('ta.nosuch');

  // autocomplete
  await src.fill('indicator("x")\nplot(');
  await src.press('End');
  await src.press('Control+End');
  await src.pressSequentially('ta.sm');
  await expect(page.getByTestId('papaya-suggest')).toContainText('ta.sma');
  await src.press('Enter');
  await expect(src).toHaveValue(/plot\(ta\.sma\(\)/);

  // add a real script
  await src.fill(RSI);
  await page.getByTestId('papaya-name').fill('My RSI');
  await expect(page.getByTestId('papaya-status')).toContainText('Papaya RSI');
  await page.getByTestId('papaya-add').click();
  await expect(page.getByTestId('indicator-legend')).toContainText('PRSI 14');
  expect(await page.evaluate(() => window.__nova!.chart.paneCount())).toBe(2);
  const ind = await page.evaluate(() => window.__nova!.api.getState().layout.charts[0]!.indicators!);
  expect(ind[0]!.type).toMatch(/^papaya:/);
  expect(ind[0]!.source).toContain('Papaya RSI');

  // edit and save: the chart picks the change up
  await src.fill(RSI.replace('input.int(14', 'input.int(21'));
  await src.press('Control+s');
  await expect(page.getByTestId('indicator-legend')).toContainText('PRSI 21');

  // the script shows up in the indicators dialog under Papaya scripts
  await page.keyboard.press('Escape');
  await page.getByTestId('indicators-button').click();
  await page.getByTestId('indicator-search').fill('papaya rsi');
  await expect(page.getByTestId('indicator-item')).toHaveCount(1);
  await page.keyboard.press('Escape');

  // survives a reload
  await page.evaluate(() => window.__nova!.api.getState().save());
  await page.reload();
  await page.waitForFunction(() => window.__nova?.ready === true);
  await expect(page.getByTestId('indicator-legend')).toContainText('PRSI 21');
  await page.screenshot({ path: 'test-results/visual/papaya.png' });
  expect(errors).toEqual([]);
});

test('every built-in example compiles in the editor', async ({ page }) => {
  await open(page);
  await page.getByTestId('papaya-tab').click();
  await page.getByTestId('papaya-open').click();
  const items = page.getByRole('menuitem');
  const n = await items.count();
  await page.keyboard.press('Escape');
  // The menu animates closed after each pick; retry the click until it is open again.
  const openMenu = async (): Promise<void> => {
    await expect(async () => {
      if (!(await page.getByRole('menu').isVisible())) await page.getByTestId('papaya-open').click();
      await expect(page.getByRole('menuitem').first()).toBeVisible({ timeout: 1000 });
    }).toPass({ timeout: 10_000 });
  };
  for (let i = 0; i < n; i++) {
    await openMenu();
    const item = page.getByRole('menuitem').nth(i);
    if (await item.isDisabled()) {
      await page.keyboard.press('Escape');
      continue;
    }
    await item.click();
    await expect(page.getByTestId('papaya-status')).toContainText('Compiles');
  }
});
