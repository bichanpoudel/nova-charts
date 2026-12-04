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
    // The menu re-renders while scripts register, which can detach the item mid-click: retry the pick.
    let skipped = false;
    await expect(async () => {
      await openMenu();
      const item = page.getByRole('menuitem').nth(i);
      if (await item.isDisabled()) {
        await page.keyboard.press('Escape');
        skipped = true;
        return;
      }
      await item.click({ timeout: 3000 });
    }).toPass({ timeout: 20_000 });
    if (skipped) continue;
    await expect(page.getByTestId('papaya-status')).toContainText('Compiles');
  }
});

test('the script editor edits like a text box: type, select all, copy, paste, cut, undo; caret uses the theme colour', async ({ page, context }) => {
  await context.grantPermissions(['clipboard-read', 'clipboard-write']);
  await open(page);
  await page.getByTestId('papaya-tab').click();
  const ta = page.getByTestId('papaya-editor').locator('textarea');
  await ta.click();
  await page.keyboard.press('Control+End');
  await page.keyboard.type('\nx = 1');
  expect(await ta.inputValue()).toContain('x = 1');
  const text = await ta.inputValue();
  await page.keyboard.press('Control+a');
  await page.keyboard.press('Control+c');
  const clip = await page.evaluate(() => navigator.clipboard.readText());
  expect(clip.replaceAll('\r', '')).toBe(text);
  await page.keyboard.press('Control+x');
  expect(await ta.inputValue()).toBe('');
  await page.keyboard.press('Control+v');
  expect((await ta.inputValue()).replaceAll('\r', '')).toBe(text);
  await page.keyboard.press('Control+z');
  expect(await ta.inputValue()).toBe('');
  // Caret follows the theme text colour (it was white, so invisible, on the light theme).
  await page.evaluate(() => window.__nova!.api.getState().setPrefs({ theme: 'light' }));
  const [caret, expected] = await ta.evaluate((el) => {
    const probe = document.createElement('span');
    probe.style.color = 'var(--nv-text)';
    el.parentElement!.appendChild(probe);
    const want = getComputedStyle(probe).color;
    probe.remove();
    return [getComputedStyle(el).caretColor, want];
  });
  expect(caret).toBe(expected);
  expect(caret).not.toBe('rgb(255, 255, 255)');
});
