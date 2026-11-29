import type { Chart } from '@nova-charts/core';

export type BenchMode = 'pan' | 'zoom' | 'crosshair';

export interface BenchResult {
  mode: BenchMode;
  frames: number;
  visibleBars: number;
  avgRenderMs: number;
  p95RenderMs: number;
  maxRenderMs: number;
  /** Measured from requestAnimationFrame timestamps. */
  fps: number;
  /** Frames whose interval exceeded 1.5 x 16.7 ms. */
  longFrames: number;
}

const percentile = (a: number[], p: number): number => {
  if (a.length === 0) return 0;
  const s = [...a].sort((x, y) => x - y);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))] as number;
};

/**
 * Drive the chart every animation frame and measure the synchronous render
 * cost plus the achieved frame rate.
 */
export function runBenchmark(chart: Chart, mode: BenchMode = 'pan', durationMs = 3000): Promise<BenchResult> {
  const ts = chart.timeScale();
  const render: number[] = [];
  const intervals: number[] = [];
  let start = 0;
  let last = 0;
  let k = 0;
  return new Promise((resolve) => {
    const step = (now: number): void => {
      if (start === 0) {
        start = now;
        last = now;
      } else {
        intervals.push(now - last);
        last = now;
      }
      k++;
      // Pan oscillates around the start position (bounded displacement, ~35 px/frame peak).
      if (mode === 'pan') ts.scrollByPixels(160 * (Math.sin(k / 4.5) - Math.sin((k - 1) / 4.5)));
      else if (mode === 'zoom') ts.zoomAt(ts.width / 2, k % 90 < 45 ? 1.04 : 1 / 1.04);
      else {
        const rect = chart.paneRect(0);
        if (rect) {
          const x = rect.x + ((k * 7) % rect.width);
          const y = rect.y + rect.height / 2 + Math.sin(k / 10) * rect.height * 0.3;
          chart.setPointer(x, y);
        }
      }
      const t0 = performance.now();
      chart.forceRender();
      render.push(performance.now() - t0);
      if (now - start < durationMs) requestAnimationFrame(step);
      else {
        const avgInterval = intervals.reduce((a, b) => a + b, 0) / Math.max(1, intervals.length);
        resolve({
          mode,
          frames: render.length,
          visibleBars: chart.getStats().visibleBars,
          avgRenderMs: render.reduce((a, b) => a + b, 0) / Math.max(1, render.length),
          p95RenderMs: percentile(render, 95),
          maxRenderMs: Math.max(...render),
          fps: 1000 / avgInterval,
          longFrames: intervals.filter((i) => i > 25).length,
        });
      }
    };
    requestAnimationFrame(step);
  });
}
