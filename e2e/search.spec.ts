import { expect, test, type Page } from '@playwright/test';

async function open(page: Page): Promise<void> {
  await page.goto('/?symbol=NYSX:ACME&interval=1h&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
}

/** Answers for queries of one or two letters arrive long after those for longer ones. */
async function answerShortQueriesLate(page: Page): Promise<void> {
  await page.evaluate(() => {
    const a = window.__nova!.adapter;
    const search = a.searchSymbols.bind(a);
    a.searchSymbols = async (q, ...rest) => {
      await new Promise((r) => setTimeout(r, q.length < 3 ? 1200 : 50));
      return search(q, ...rest);
    };
  });
}

/** Type the start of a ticker, let its search go out, then finish it. */
async function typeInTwoSteps(page: Page): Promise<void> {
  await page.keyboard.type('e');
  await page.waitForTimeout(300);
  await page.keyboard.type('th');
}

test('watchlist search ignores a late answer to an earlier query', async ({ page }) => {
  await open(page);
  await page.keyboard.press('Alt+w');
  await page.getByTestId('watch-add').click();
  await answerShortQueriesLate(page);
  await typeInTwoSteps(page);
  const rows = page.getByTestId('watchlist').locator('ul').first().getByRole('button');
  await expect(rows.first()).toContainText('ETH');
  await page.waitForTimeout(1500);
  for (const text of await rows.allTextContents()) expect(text).toContain('ETH');
});

test('symbol search ignores a late answer to an earlier query', async ({ page }) => {
  await open(page);
  await answerShortQueriesLate(page);
  await page.keyboard.type('e');
  await expect(page.getByTestId('symbol-search-input')).toBeFocused();
  await page.waitForTimeout(300);
  await page.keyboard.type('th');
  const dialog = page.getByRole('dialog');
  await expect(dialog).toContainText('ETHUSD');
  await page.waitForTimeout(1500);
  await expect(dialog).not.toContainText('ACME');
  await expect(dialog).not.toContainText('EURUSD');
});

test('quick search ignores a late answer to an earlier query', async ({ page }) => {
  await open(page);
  await answerShortQueriesLate(page);
  await page.keyboard.press('Control+k');
  await expect(page.getByTestId('palette-input')).toBeFocused();
  await typeInTwoSteps(page);
  const list = page.getByRole('listbox', { name: 'Quick search results' });
  await expect(list).toContainText('ETHUSD');
  await page.waitForTimeout(1500);
  const found = await list.getByRole('group', { name: /symbols/i }).getByTestId('palette-row').allTextContents();
  expect(found.length).toBeGreaterThan(0);
  for (const text of found) expect(text).toContain('ETH');
});

test('quick search does not say "Nothing matches" while symbols are still coming', async ({ page }) => {
  await open(page);
  await page.evaluate(() => {
    const a = window.__nova!.adapter;
    const search = a.searchSymbols.bind(a);
    a.searchSymbols = async (...args) => {
      await new Promise((r) => setTimeout(r, 1200));
      return search(...args);
    };
  });
  await page.keyboard.press('Control+k');
  await page.getByTestId('palette-input').fill('xrpusd');
  await page.waitForTimeout(500);
  // Checked once, not retried: the message must not be there even for a moment.
  expect(await page.getByTestId('palette-empty').count()).toBe(0);
  await expect(page.getByTestId('palette-row').first()).toContainText('XRPUSD');
});
