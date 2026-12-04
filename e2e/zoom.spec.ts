import { expect, test, type Page } from '@playwright/test';

const lastBarX = (page: Page) =>
  page.evaluate(() => {
    const c = window.__nova!.chart;
    return c.timeScale().indexToX(c.mainSeries()!.store.length - 1);
  });

async function open(page: Page): Promise<{ x: number; y: number; w: number; h: number }> {
  await page.goto('/?bars=20000&live=0');
  await page.waitForFunction(() => window.__nova?.ready === true);
  await page.evaluate(() => window.__nova!.chart.forceRender());
  const b = (await page.locator('[data-testid="chart-0"]').boundingBox())!;
  return { x: b.x, y: b.y, w: b.width, h: b.height };
}

test('wheel zoom keeps the last bar fixed wherever the cursor is', async ({ page }) => {
  const b = await open(page);
  const x0 = await lastBarX(page);
  for (const fx of [0.1, 0.5, 0.85]) {
    await page.mouse.move(b.x + b.w * fx, b.y + b.h / 2);
    for (const dy of [-240, -120, 360, 500, -300]) {
      await page.mouse.wheel(0, dy);
      await page.evaluate(() => window.__nova!.chart.forceRender());
      expect(Math.abs((await lastBarX(page)) - x0)).toBeLessThan(0.01);
    }
  }
});

test('ctrl + wheel anchors at the cursor instead', async ({ page }) => {
  const b = await open(page);
  // Whole pixels: browsers round pointer coordinates, which would shift the anchor slightly.
  const mx = Math.round(b.x + b.w * 0.4);
  const px = mx - b.x;
  await page.mouse.move(mx, Math.round(b.y + b.h / 2));
  const idx0 = await page.evaluate((x) => window.__nova!.chart.timeScale().xToIndex(x - window.__nova!.chart.paneRect(0)!.x), px);
  const last0 = await lastBarX(page);
  await page.keyboard.down('Control');
  await page.mouse.wheel(0, -200);
  await page.keyboard.up('Control');
  const idx1 = await page.evaluate((x) => window.__nova!.chart.timeScale().xToIndex(x - window.__nova!.chart.paneRect(0)!.x), px);
  expect(Math.abs(idx1 - idx0)).toBeLessThan(0.01);
  expect(Math.abs((await lastBarX(page)) - last0)).toBeGreaterThan(1);
});

test('"Go to live" appears off the live edge, End and the button return; Alt+R resets', async ({ page }) => {
  const b = await open(page);
  const button = page.locator('.nova-go-live');
  await expect(button).toBeHidden();
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + 600, b.y + b.h / 2, { steps: 10 });
  await page.mouse.up();
  await expect(button).toBeVisible();
  await button.click();
  await expect(button).toBeHidden();

  await page.locator('.nova-chart').focus();
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await page.keyboard.press('ArrowLeft');
  await expect(button).toBeVisible();
  await page.keyboard.press('End');
  await expect(button).toBeHidden();

  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.wheel(0, -600);
  const axisX = b.x + b.w - 20;
  await page.mouse.move(axisX, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(axisX, b.y + b.h / 2 + 100, { steps: 5 });
  await page.mouse.up();
  await page.locator('.nova-chart').focus();
  await page.keyboard.press('Alt+r');
  const st = await page.evaluate(() => {
    const c = window.__nova!.chart;
    return { auto: c.priceScale('right').isAutoScale(), spacing: c.timeScale().barSpacing, def: c.timeScale().options.barSpacing };
  });
  expect(st.auto).toBe(true);
  expect(st.spacing).toBe(st.def);
});

test('mouse fling has no inertia by default', async ({ page }) => {
  const b = await open(page);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.w / 2 + 300, b.y + b.h / 2, { steps: 3 });
  await page.mouse.up();
  const o1 = await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset);
  await page.waitForTimeout(300);
  const o2 = await page.evaluate(() => window.__nova!.chart.timeScale().rightOffset);
  expect(o2).toBe(o1);
});

test('one wheel notch zooms about 10%, and a huge delta is capped', async ({ page }) => {
  const b = await open(page);
  const spacing = (): Promise<number> => page.evaluate(() => window.__nova!.chart.timeScale().barSpacing);
  await page.mouse.move(b.x + b.w / 2, b.y + b.h / 2);
  const s0 = await spacing();
  await page.mouse.wheel(0, -100);
  await page.evaluate(() => window.__nova!.chart.forceRender());
  const r1 = (await spacing()) / s0;
  expect(r1).toBeGreaterThan(1.08);
  expect(r1).toBeLessThan(1.12);
  const s1 = await spacing();
  await page.mouse.wheel(0, -3000);
  await page.evaluate(() => window.__nova!.chart.forceRender());
  expect((await spacing()) / s1).toBeLessThan(1.14);
});
