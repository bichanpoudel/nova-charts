import { expect, test } from '@playwright/test';

/**
 * Phase 1 gate: pan/zoom 100k+ bars at 60 fps.
 * The budget per frame is 16.7 ms; we require the synchronous chart render
 * to stay well inside it (p95 < 8 ms) so the browser has headroom.
 */
const RENDER_P95_BUDGET_MS = 8;

for (const bars of [100_000, 200_000]) {
  test(`perf: ${bars.toLocaleString()} bars`, async ({ page }) => {
    await page.goto(`/?bars=${bars}&live=0`);
    await page.waitForFunction(() => window.__nova?.ready === true, undefined, { timeout: 60_000 });
    const results = await page.evaluate(async () => {
      const n = window.__nova!;
      const ts = n.chart.timeScale();
      const out = [];
      ts.reset();
      out.push({ view: 'default zoom', ...(await n.runBenchmark('pan', 2000)) });
      out.push({ view: 'default zoom', ...(await n.runBenchmark('zoom', 2000)) });
      out.push({ view: 'default zoom', ...(await n.runBenchmark('crosshair', 1500)) });
      ts.fitContent();
      out.push({ view: 'all bars visible', ...(await n.runBenchmark('pan', 2000)) });
      ts.fitContent();
      out.push({ view: 'all bars visible', ...(await n.runBenchmark('zoom', 2000)) });
      ts.fitContent();
      out.push({ view: 'all bars visible', ...(await n.runBenchmark('crosshair', 1500)) });
      return out;
    });
    const memory = await page.evaluate(() => {
      const m = (performance as Performance & { memory?: { usedJSHeapSize: number } }).memory;
      return m ? m.usedJSHeapSize / 1024 / 1024 : null;
    });
    console.log(`\n${bars.toLocaleString()} bars${memory !== null ? `, JS heap ${memory.toFixed(1)} MB` : ''}`);
    for (const r of results) {
      console.log(
        `  ${r.view.padEnd(17)} ${r.mode.padEnd(9)} fps ${r.fps.toFixed(1).padStart(5)}  render avg ${r.avgRenderMs.toFixed(2)} ms  p95 ${r.p95RenderMs.toFixed(2)} ms  max ${r.maxRenderMs.toFixed(2)} ms  visible ${r.visibleBars}`,
      );
    }
    for (const r of results) {
      expect(r.p95RenderMs, `${r.view} ${r.mode} p95`).toBeLessThan(RENDER_P95_BUDGET_MS);
      expect(r.fps, `${r.view} ${r.mode} fps`).toBeGreaterThan(55);
    }
    if (memory !== null) expect(memory).toBeLessThan(100);
  });
}
