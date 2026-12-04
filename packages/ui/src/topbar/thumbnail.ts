import { chartRegistry } from '../chart/registry';

/** Small JPEG of the active chart for the layout list. */
export function layoutThumbnail(chartId: string | undefined): string | undefined {
  const chart = chartRegistry.get(chartId);
  if (!chart) return undefined;
  try {
    const shot = chart.takeScreenshot();
    const w = 240;
    const h = Math.round((shot.height / shot.width) * w) || 135;
    const c = document.createElement('canvas');
    c.width = w;
    c.height = h;
    c.getContext('2d')?.drawImage(shot, 0, 0, w, h);
    return c.toDataURL('image/jpeg', 0.7);
  } catch {
    return undefined;
  }
}
