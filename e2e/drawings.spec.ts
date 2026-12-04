import { expect, test, type Page } from '@playwright/test';

type Box = { x: number; y: number; width: number; height: number };

async function open(page: Page, query = 'symbol=NOVX:BTCUSD&interval=1h&live=0'): Promise<Box> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(e.message));
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  expect(errors).toEqual([]);
  return (await page.locator('[data-testid="chart-0"]').boundingBox())!;
}

const at = (b: Box, fx: number, fy: number): [number, number] => [b.x + b.width * fx, b.y + b.height * fy];

const drawings = (page: Page, symbol = 'NOVX:BTCUSD') =>
  page.evaluate((sym) => window.__nova!.api.getState().layout.drawings?.[sym] ?? [], symbol);

async function pickTool(page: Page, category: string, type: string): Promise<void> {
  await page.getByTestId(`tool-flyout-${category}`).click();
  await page.getByTestId(`tool-${type}`).click();
}

async function clicks(page: Page, b: Box, pts: Array<[number, number]>): Promise<void> {
  for (const [fx, fy] of pts) await page.mouse.click(...at(b, fx, fy));
}

test('draw ten different tools from the toolbar, then undo and persist', async ({ page }) => {
  const b = await open(page);
  const plan: Array<[string, string, Array<[number, number]>]> = [
    ['lines', 'trend-line', [[0.1, 0.6], [0.3, 0.3]]],
    ['lines', 'horizontal-line', [[0.5, 0.2]]],
    ['lines', 'parallel-channel', [[0.1, 0.8], [0.3, 0.6], [0.2, 0.9]]],
    ['fib', 'fib-retracement', [[0.35, 0.7], [0.45, 0.3]]],
    ['fib', 'gann-box', [[0.5, 0.5], [0.6, 0.7]]],
    ['patterns', 'abcd', [[0.6, 0.8], [0.65, 0.6], [0.7, 0.7], [0.75, 0.5]]],
    ['forecast', 'short-position', [[0.8, 0.4]]],
    ['forecast', 'price-range', [[0.4, 0.8], [0.42, 0.9]]],
    ['shapes', 'ellipse', [[0.2, 0.2], [0.3, 0.3]]],
    ['annotation', 'flag-mark', [[0.7, 0.3]]],
  ];
  for (const [cat, type, pts] of plan) {
    await pickTool(page, cat, type);
    await clicks(page, b, pts);
  }
  const list = await drawings(page);
  expect(list.map((d) => d.type)).toEqual(plan.map((p) => p[1]));
  // Undo removes the last one; redo restores it.
  await page.getByTestId('undo').click();
  expect(await drawings(page)).toHaveLength(9);
  await page.getByTestId('redo').click();
  expect(await drawings(page)).toHaveLength(10);
  // Save and reload: drawings come back.
  await page.keyboard.press('Control+s');
  await expect(page.getByTestId('save-status')).toHaveText('Saved');
  await page.reload();
  await page.waitForFunction(() => window.__nova?.ready === true);
  expect(await drawings(page)).toHaveLength(10);
});

test('drag creation, selection toolbar, move, delete and lock', async ({ page }) => {
  const b = await open(page);
  await pickTool(page, 'shapes', 'rectangle');
  // Click-drag creates in one gesture.
  await page.mouse.move(...at(b, 0.3, 0.3));
  await page.mouse.down();
  await page.mouse.move(...at(b, 0.45, 0.5), { steps: 8 });
  await page.mouse.up();
  let [d] = await drawings(page);
  expect(d!.type).toBe('rectangle');
  // Selected after creation: the floating toolbar appears; change colour.
  await expect(page.getByTestId('drawing-toolbar')).toBeVisible();
  await page.getByTestId('dt-color').click();
  await page.getByRole('button', { name: 'Colour #EF4F6B' }).click();
  [d] = await drawings(page);
  expect(d!.style.color).toBe('#EF4F6B');
  // Move by dragging the edge.
  const before = d!.points[0]!;
  const [ex, ey] = at(b, 0.3, 0.4);
  await page.mouse.move(ex, ey);
  await page.mouse.down();
  await page.mouse.move(ex + 80, ey + 40, { steps: 6 });
  await page.mouse.up();
  [d] = await drawings(page);
  expect(d!.points[0]!.time).toBeGreaterThan(before.time);
  expect(d!.points[0]!.price).toBeLessThan(before.price);
  // Lock: dragging no longer moves it.
  await page.getByTestId('dt-lock').click();
  const locked = (await drawings(page))[0]!.points[0]!;
  await page.mouse.move(ex + 80, ey + 40);
  await page.mouse.down();
  await page.mouse.move(ex + 200, ey, { steps: 4 });
  await page.mouse.up();
  expect((await drawings(page))[0]!.points[0]).toEqual(locked);
  // Unlock, then Delete key removes it.
  await page.mouse.click(ex + 80, ey + 40);
  await page.getByTestId('dt-lock').click();
  await page.keyboard.press('Delete');
  expect(await drawings(page)).toHaveLength(0);
});

test('handle drag, strong magnet snaps to OHLC, shift constrains angle', async ({ page }) => {
  const b = await open(page);
  await page.getByTestId('action-magnet').click();
  await page.getByTestId('magnet-strong').click();
  await page.keyboard.press('Alt+t');
  await clicks(page, b, [[0.5, 0.45], [0.6, 0.35]]);
  const [d] = await drawings(page);
  const snapped = await page.evaluate((p) => {
    const st = window.__nova!.chart.mainSeries()!.store;
    const i = st.indexAtOrBefore(p.time);
    return st.time[i] === p.time && [st.open[i], st.high[i], st.low[i], st.close[i]].includes(p.price);
  }, d!.points[0]!);
  expect(snapped).toBe(true);
  // Shift while placing the second point snaps to 45° steps (here: horizontal).
  await page.getByTestId('action-magnet').click();
  await page.getByTestId('magnet-off').click();
  await page.keyboard.press('Alt+t');
  await page.mouse.click(...at(b, 0.2, 0.7));
  await page.keyboard.down('Shift');
  await page.mouse.click(...at(b, 0.35, 0.71));
  await page.keyboard.up('Shift');
  const flat = (await drawings(page))[1]!;
  expect(Math.abs(flat.points[0]!.price - flat.points[1]!.price) / flat.points[0]!.price).toBeLessThan(0.0005);
  // Drag the second handle somewhere else.
  const h = await page.evaluate((p) => {
    const c = window.__nova!.chart;
    return { x: c.timeToX(p.time), y: c.priceToY(p.price) };
  }, flat.points[1]!);
  await page.mouse.click(...at(b, 0.27, 0.705));
  await page.mouse.move(b.x + h.x, b.y + h.y);
  await page.mouse.down();
  await page.mouse.move(b.x + h.x + 30, b.y + h.y - 60, { steps: 5 });
  await page.mouse.up();
  const moved = (await drawings(page))[1]!;
  expect(moved.points[1]!.price).toBeGreaterThan(flat.points[1]!.price);
});

test('remove all drawings with undo', async ({ page }) => {
  const b = await open(page);
  await page.keyboard.press('Alt+h');
  await clicks(page, b, [[0.5, 0.3]]);
  await page.keyboard.press('Alt+v');
  await clicks(page, b, [[0.4, 0.5]]);
  await page.getByTestId('action-remove').click();
  await page.getByTestId('remove-drawings').click();
  // in-app confirmation (no browser dialog)
  await expect(page.getByRole('dialog')).toContainText('Remove 2 drawings?');
  await page.getByTestId('app-dialog-ok').click();
  await expect.poll(() => drawings(page)).toHaveLength(0);
  await page.keyboard.press('Control+z');
  expect(await drawings(page)).toHaveLength(2);
});

test('settings dialog edits levels; text tools edit inline', async ({ page }) => {
  const b = await open(page);
  await page.keyboard.press('Alt+f');
  await clicks(page, b, [[0.3, 0.7], [0.5, 0.3]]);
  await page.getByTestId('dt-settings').click();
  await page.getByRole('tab', { name: 'levels' }).click();
  await page.getByRole('checkbox', { name: 'Show level 0.236' }).uncheck();
  await page.getByTestId('drawing-settings-ok').click();
  const fib = (await drawings(page))[0]!;
  expect(fib.style.levels.find((l) => l.value === 0.236)!.visible).toBe(false);

  await pickTool(page, 'annotation', 'text');
  await clicks(page, b, [[0.6, 0.5]]);
  const editor = page.getByTestId('drawing-text-editor');
  await expect(editor).toBeVisible();
  await editor.fill('Breakout level');
  await page.keyboard.press('Enter');
  const t = (await drawings(page)).find((d) => d.type === 'text')!;
  expect(t.style.text).toBe('Breakout level');
});

test('smart tools generate editable drawings', async ({ page }) => {
  await open(page);
  await page.getByTestId('rail-analyzer').click();
  await page.getByTestId('smart-fvg').click();
  const list = await drawings(page);
  expect(list.length).toBeGreaterThan(0);
  expect(list.every((d) => d.type === 'rectangle' && d.group)).toBe(true);
  // Like an indicator: the same switch takes it off the chart again.
  await page.getByTestId('smart-fvg').click();
  await expect.poll(() => drawings(page)).toHaveLength(0);
});

test('drawings sync across charts with the same symbol and paste between charts', async ({ page }) => {
  const b = await open(page);
  await page.getByTestId('grid-menu').click();
  await page.getByRole('menuitem', { name: '2 charts side by side' }).click();
  await page.waitForFunction(() => window.__nova?.ready === true);
  const left = (await page.locator('[data-testid="chart-0"]').boundingBox())!;
  await page.keyboard.press('Alt+h');
  await page.mouse.click(left.x + left.width * 0.5, left.y + left.height * 0.3);
  // Same symbol on chart 1: the line is there too.
  const counts = await page.evaluate(() => {
    const s = window.__nova!.api.getState();
    return s.layout.charts.map((c) => (s.layout.drawings?.[c.symbol] ?? []).length);
  });
  expect(counts).toEqual([1, 1]);
  // Change chart 1 to another symbol and paste the copied line there.
  await page.keyboard.press('Control+c');
  const right = (await page.locator('[data-testid="chart-1"]').boundingBox())!;
  await page.mouse.click(right.x + right.width * 0.5, right.y + right.height * 0.6);
  await page.evaluate(() => window.__nova!.api.getState().updateChart({ symbol: 'NOVX:ETHUSD' }, 1));
  await page.waitForFunction(() => window.__nova?.ready === true);
  await page.mouse.click(right.x + right.width * 0.5, right.y + right.height * 0.6);
  await page.keyboard.press('Control+v');
  expect(await drawings(page, 'NOVX:ETHUSD')).toHaveLength(1);
  void b;
});

test('position tool: resize cursors on its handles, pointer on the body, reverse long to short', async ({ page }) => {
  const b = await open(page);
  await pickTool(page, 'forecast', 'long-position');
  await page.mouse.click(...at(b, 0.5, 0.5));
  const [d] = await drawings(page);
  expect(d!.type).toBe('long-position');
  const cursor = (): Promise<string> => page.evaluate(() => window.__nova!.chart.root.style.cursor);
  // Screen positions of the anchors from the chart's own scales.
  const pts = await page.evaluate((anchors) => {
    const c = window.__nova!.chart;
    const r = c.root.getBoundingClientRect();
    return anchors.map((a) => ({ x: r.left + c.timeToX(a.time), y: r.top + c.priceToY(a.price, 0) }));
  }, d!.points);
  const [e, t, s] = pts as [{ x: number; y: number }, { x: number; y: number }, { x: number; y: number }];
  await page.mouse.move(e.x, t.y);
  expect(await cursor()).toBe('ns-resize');
  await page.mouse.move(e.x, s.y);
  expect(await cursor()).toBe('ns-resize');
  await page.mouse.move(t.x, e.y);
  expect(await cursor()).toBe('ew-resize');
  await page.mouse.move((e.x + t.x) / 2, (e.y + t.y) / 2 + 3);
  expect(await cursor()).toBe('pointer');
  await page.getByTestId('dt-reverse').click();
  const [r] = await drawings(page);
  expect(r!.type).toBe('short-position');
  expect(r!.points[1]!.price).toBeLessThan(r!.points[0]!.price);
  expect(r!.points[2]!.price).toBeGreaterThan(r!.points[0]!.price);
});

test('two-click text tools keep the editor focused: typing several words goes into the drawing', async ({ page }) => {
  const b = await open(page);
  for (const [type, pts] of [['text', [[0.3, 0.3]]], ['callout', [[0.6, 0.6], [0.7, 0.5]]]] as const) {
    await pickTool(page, 'annotation', type);
    await clicks(page, b, pts as unknown as Array<[number, number]>);
    const editor = page.getByTestId('drawing-text-editor');
    await expect(editor).toBeFocused();
    await page.keyboard.type('breakout above the range');
    // Still editing after several words (spaces must not leave the editor or trigger shortcuts).
    await expect(editor).toBeFocused();
    await page.keyboard.press('Enter');
    const list = await drawings(page);
    expect(list.find((d) => d.type === type)!.style.text).toBe('breakout above the range');
  }
  await expect(page.getByTestId('symbol-search-input')).toHaveCount(0);
});

test('tool fly-outs: grouped lists, measurers under forecasting, emoji and symbol tabs', async ({ page }) => {
  await open(page);
  await page.getByTestId('tool-flyout-forecast').click();
  await expect(page.getByText('Measurers', { exact: true })).toBeVisible();
  await expect(page.getByTestId('tool-date-price-range')).toBeVisible();
  await page.keyboard.press('Escape');
  await page.getByTestId('tool-flyout-stickers').click();
  await page.getByTestId('sticker-tab-symbols').click();
  await page.getByRole('button', { name: 'star filled' }).click();
  expect(await page.evaluate(() => window.__nova!.api.getState().activeTool)).toBe('emoji');
});

test('brush stays armed for several strokes; a stroke is edited by its two ends', async ({ page }) => {
  const b = await open(page);
  await pickTool(page, 'shapes', 'brush');
  for (const y of [0.3, 0.5]) {
    await page.mouse.move(...at(b, 0.3, y));
    await page.mouse.down();
    await page.mouse.move(...at(b, 0.5, y - 0.1), { steps: 12 });
    await page.mouse.up();
  }
  let list = await drawings(page);
  expect(list.filter((d) => d.type === 'brush')).toHaveLength(2);
  expect(list[0]!.points.length).toBeGreaterThan(5);
  expect(await page.evaluate(() => window.__nova!.api.getState().activeTool)).toBe('brush');
  await page.keyboard.press('Escape');
  expect(await page.evaluate(() => window.__nova!.api.getState().activeTool)).toBeNull();
  // Select the first stroke and drag its end: the start stays, the end moves.
  const d0 = list[0]!;
  const pts = await page.evaluate((a) => {
    const c = window.__nova!.chart;
    const r = c.root.getBoundingClientRect();
    return a.map((p) => ({ x: r.left + c.timeToX(p.time), y: r.top + c.priceToY(p.price, 0) }));
  }, [d0.points[0]!, d0.points[Math.floor(d0.points.length / 2)]!, d0.points[d0.points.length - 1]!]);
  await page.mouse.click(pts[1]!.x, pts[1]!.y);
  await page.mouse.move(pts[2]!.x, pts[2]!.y);
  await page.mouse.down();
  await page.mouse.move(pts[2]!.x + 60, pts[2]!.y + 40, { steps: 6 });
  await page.mouse.up();
  list = await drawings(page);
  const moved = list.find((d) => d.id === d0.id)!;
  expect(moved.points[0]).toEqual(d0.points[0]);
  expect(moved.points.length).toBe(d0.points.length);
  expect(moved.points[moved.points.length - 1]!.price).not.toBe(d0.points[d0.points.length - 1]!.price);
});

test('tools deselect after one drawing; Stay in drawing mode and brushes keep going until Esc', async ({ page }) => {
  const b = await open(page);
  const state = (): Promise<{ tool: string | null; n: number }> =>
    page.evaluate(() => {
      const s = window.__nova!.api.getState();
      return { tool: s.activeTool, n: (s.layout.drawings?.[s.layout.charts[s.layout.active]!.symbol] ?? []).length };
    });
  const arm = (t: string): Promise<void> => page.evaluate((x) => window.__nova!.api.getState().setActiveTool(x), t);
  // One drawing from several categories, then the tool is released.
  for (const [tool, pts] of [['rectangle', [[0.3, 0.4], [0.5, 0.6]]], ['long-position', [[0.3, 0.5]]], ['date-range', [[0.3, 0.4], [0.5, 0.6]]], ['fib-retracement', [[0.3, 0.4], [0.5, 0.6]]]] as const) {
    await page.evaluate(() => window.__nova!.api.getState().setDrawings(window.__nova!.api.getState().layout.charts[0]!.symbol, []));
    await arm(tool);
    await clicks(page, b, pts.map((p) => [...p] as [number, number]));
    const s = await state();
    expect(s.n, tool).toBeGreaterThan(0);
    expect(s.tool, `${tool} should deselect`).toBeNull();
  }
  // Stay in drawing mode keeps the tool armed.
  await page.getByTestId('action-stay').click();
  await arm('rectangle');
  await clicks(page, b, [[0.3, 0.4], [0.5, 0.6]]);
  expect((await state()).tool).toBe('rectangle');
  await page.keyboard.press('Escape');
  expect((await state()).tool).toBeNull();
  await page.getByTestId('action-stay').click();
});

test('Esc after a half-drawn shape releases the tool; clicking the armed rail button again releases it', async ({ page }) => {
  const b = await open(page);
  const tool = (): Promise<string | null> => page.evaluate(() => window.__nova!.api.getState().activeTool);
  await page.getByTestId('tool-cat-lines').click();
  expect(await tool()).toBe('trend-line');
  await clicks(page, b, [[0.3, 0.4]]);
  await page.keyboard.press('Escape');
  await expect.poll(tool).toBeNull();
  expect(await drawings(page)).toHaveLength(0);
  await page.getByTestId('tool-cat-forecast').click();
  expect(await tool()).not.toBeNull();
  await page.getByTestId('tool-cat-forecast').click();
  await expect.poll(tool).toBeNull();
  await expect(page.getByTestId('tool-cat-forecast')).toHaveAttribute('aria-pressed', 'false');
});

test('new drawings take the theme accent, so colour themes change the default colour', async ({ page }) => {
  const b = await open(page);
  await page.evaluate(() => window.__nova!.api.getState().setPrefs({ colorTheme: 'teal' }));
  await page.evaluate(() => window.__nova!.api.getState().setActiveTool('trend-line'));
  await clicks(page, b, [[0.3, 0.4], [0.5, 0.6]]);
  const d = (await drawings(page))[0]!;
  expect(d.style.color.toLowerCase()).toBe('#19c3b1');
});

test('rail search finds any tool and arms it; flyouts have no search box', async ({ page }) => {
  await open(page);
  await page.getByTestId('tool-search').click();
  await page.getByTestId('tool-search-input').fill('fib ret');
  await page.getByTestId('search-fib-retracement').click();
  expect(await page.evaluate(() => window.__nova!.api.getState().activeTool)).toBe('fib-retracement');
  await page.keyboard.press('Escape');
  await page.getByTestId('tool-flyout-lines').click();
  await expect(page.getByRole('textbox', { name: 'Search tools' })).toHaveCount(0);
});
