import { expect, test, type Page } from '@playwright/test';

async function openDemo(page: Page, query: string): Promise<void> {
  const errors: string[] = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  page.on('console', (m) => {
    if (m.type() === 'error') errors.push(m.text());
  });
  await page.goto(`/?${query}`);
  await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 30_000 });
  // Let the first frames render.
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  expect(errors, errors.join('\n')).toEqual([]);
}

/** Fraction of pixels on a layer canvas that differ from the top-left pixel. */
async function inkRatio(page: Page, layer: 'main' | 'overlay'): Promise<number> {
  return page.evaluate((id) => {
    const c = document.querySelector(`canvas[data-layer="${id}"]`) as HTMLCanvasElement;
    const ctx = c.getContext('2d') as CanvasRenderingContext2D;
    const d = ctx.getImageData(0, 0, c.width, c.height).data;
    const r0 = d[0]!;
    const g0 = d[1]!;
    const b0 = d[2]!;
    const a0 = d[3]!;
    let diff = 0;
    for (let i = 0; i < d.length; i += 16) {
      if (d[i] !== r0 || d[i + 1] !== g0 || d[i + 2] !== b0 || d[i + 3] !== a0) diff++;
    }
    return diff / (d.length / 16);
  }, layer);
}

test('renders candles, axes and legend without errors', async ({ page }) => {
  await openDemo(page, 'bars=5000&live=0');
  expect(await inkRatio(page, 'main')).toBeGreaterThan(0.02);
  await page.screenshot({ path: 'test-results/demo-dark.png' });
  await page.getByRole('button', { name: /switch to light theme/i }).click();
  await expect
    .poll(async () => {
      await page.evaluate(() => window.__nova!.chart.forceRender());
      const bg = await page.evaluate(() => {
        const c = document.querySelector('canvas[data-layer="main"]') as HTMLCanvasElement;
        return Array.from((c.getContext('2d') as CanvasRenderingContext2D).getImageData(5, 5, 1, 1).data);
      });
      return bg.slice(0, 3);
    })
    .toEqual([255, 255, 255]);
  await page.screenshot({ path: 'test-results/demo-light.png' });
});

test('every chart type renders', async ({ page }) => {
  await openDemo(page, 'bars=2000&live=0');
  const types = await page.evaluate(() => {
    const chart = window.__nova!.chart;
    const main = chart.mainSeries()!;
    const out: Record<string, number> = {};
    for (const t of ['candles', 'hollow-candles', 'bars', 'high-low', 'line', 'line-markers', 'step-line', 'area', 'baseline', 'columns'] as const) {
      main.setType(t);
      chart.forceRender();
      out[t] = chart.getStats().lastMainMs;
    }
    return out;
  });
  expect(Object.keys(types)).toHaveLength(10);
  expect(await inkRatio(page, 'main')).toBeGreaterThan(0.02);
});

test('wheel zooms, drag pans, hover shows crosshair, axis double-click resets', async ({ page }) => {
  await openDemo(page, 'bars=5000&live=0');
  const box = (await page.locator('[data-testid="chart-0"]').boundingBox())!;
  const cx = box.x + box.width / 2;
  const cy = box.y + box.height / 2;
  const spacing0 = await page.evaluate(() => window.__nova!.chart.timeScale().barSpacing);
  await page.mouse.move(cx, cy);
  await page.mouse.wheel(0, -300);
  await page.waitForTimeout(50);
  const spacing1 = await page.evaluate(() => window.__nova!.chart.timeScale().barSpacing);
  expect(spacing1).toBeGreaterThan(spacing0);

  const off0 = await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset);
  await page.mouse.move(cx, cy);
  await page.mouse.down();
  await page.mouse.move(cx + 200, cy, { steps: 8 });
  await page.mouse.up();
  const off1 = await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset);
  expect(off1).toBeLessThan(off0); // dragged right: history revealed

  await page.mouse.move(cx - 100, cy - 50);
  await page.evaluate(() => window.__nova!.chart.forceRender());
  expect(await inkRatio(page, 'overlay')).toBeGreaterThan(0.002);

  // Drag the price axis to scale, then double-click to restore auto-scale.
  const axisX = box.x + box.width - 20;
  await page.mouse.move(axisX, cy);
  await page.mouse.down();
  await page.mouse.move(axisX, cy + 120, { steps: 6 });
  await page.mouse.up();
  expect(await page.evaluate(() => window.__nova!.chart.priceScale('right').isAutoScale())).toBe(false);
  await page.mouse.dblclick(axisX, cy);
  expect(await page.evaluate(() => window.__nova!.chart.priceScale('right').isAutoScale())).toBe(true);
});

test('keyboard navigation pans and zooms', async ({ page }) => {
  await openDemo(page, 'bars=5000&live=0');
  await page.locator('.nova-chart').focus();
  const s0 = await page.evaluate(() => window.__nova!.chart.timeScale().barSpacing);
  await page.keyboard.press('ArrowUp');
  expect(await page.evaluate(() => window.__nova!.chart.timeScale().barSpacing)).toBeGreaterThan(s0);
  const o0 = await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset);
  await page.keyboard.press('ArrowLeft');
  expect(await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset)).toBeLessThan(o0);
});

test('live updates move the last bar', async ({ page }) => {
  await openDemo(page, 'bars=2000&interval=1s&live=1');
  const n0 = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  await page.waitForTimeout(2600);
  const n1 = await page.evaluate(() => window.__nova!.chart.mainSeries()!.store.length);
  expect(n1).toBeGreaterThan(n0);
});

test('screenshot export uses the requested pixel ratio', async ({ page }) => {
  await openDemo(page, 'bars=1000&live=0');
  const size = await page.evaluate(() => {
    const c = window.__nova!.chart;
    const shot = c.takeScreenshot({ pixelRatio: 2 });
    return { w: shot.width, h: shot.height, css: c.size() };
  });
  expect(size.w).toBe(size.css.width * 2);
  expect(size.h).toBe(size.css.height * 2);
});
