import { chartRegistry, drawingRegistry } from '../chart/registry';

/** Composite the whole grid at 2x for export. */
export function snapshotCanvas(chartIds: string[], includeDrawings = true): HTMLCanvasElement | null {
  // Temporarily hide drawings for the capture when asked.
  const restore: Array<() => void> = [];
  if (!includeDrawings) {
    for (const id of chartIds) {
      const m = drawingRegistry.get(id);
      if (!m) continue;
      const prev = m.hideAll;
      m.hideAll = true;
      restore.push(() => {
        m.hideAll = prev;
        chartRegistry.get(id)?.requestRedraw('drawings');
      });
    }
  }
  try {
    return capture(chartIds);
  } finally {
    restore.forEach((r) => r());
  }
}

export function capture(chartIds: string[]): HTMLCanvasElement | null {
  const shots = chartIds.map((id) => {
    const chart = chartRegistry.get(id);
    return chart ? { shot: chart.takeScreenshot({ pixelRatio: Math.max(2, window.devicePixelRatio || 1) }), el: chart.root } : null;
  });
  const ok = shots.filter((s): s is NonNullable<typeof s> => s !== null);
  if (ok.length === 0) return null;
  if (ok.length === 1) return ok[0]!.shot;
  const rects = ok.map((s) => s.el.getBoundingClientRect());
  const minX = Math.min(...rects.map((r) => r.left));
  const minY = Math.min(...rects.map((r) => r.top));
  const maxX = Math.max(...rects.map((r) => r.right));
  const maxY = Math.max(...rects.map((r) => r.bottom));
  const k = ok[0]!.shot.width / rects[0]!.width;
  const out = document.createElement('canvas');
  out.width = Math.round((maxX - minX) * k);
  out.height = Math.round((maxY - minY) * k);
  const ctx = out.getContext('2d')!;
  ok.forEach((s, i) => {
    const r = rects[i]!;
    ctx.drawImage(s.shot, Math.round((r.left - minX) * k), Math.round((r.top - minY) * k));
  });
  return out;
}
