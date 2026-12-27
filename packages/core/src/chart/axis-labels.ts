/** A last-value label on a price axis. `y` is the centre of its first line, `h` its full height. */
export interface AxisLabel {
  y: number;
  h: number;
}

/**
 * Spread overlapping labels apart: sorted by price, stacked downwards, then shifted back
 * inside the pane. Sorts the array and moves `y` in place.
 */
export function layoutAxisLabels(labels: AxisLabel[], top: number, height: number, lineH: number): void {
  labels.sort((p, q) => p.y - q.y);
  for (let i = 1; i < labels.length; i++) {
    const prev = labels[i - 1]!;
    labels[i]!.y = Math.max(labels[i]!.y, prev.y + prev.h + 1);
  }
  const last = labels[labels.length - 1];
  if (!last) return;
  const over = Math.max(0, last.y - lineH / 2 + last.h - (top + height));
  for (const l of labels) l.y = Math.min(top + height - l.h + lineH / 2, Math.max(top + lineH / 2, l.y - over));
}

/** Whether a tick label centred at `y` (half its text height given) would touch a placed label. */
export function hidesTick(labels: readonly AxisLabel[], y: number, lineH: number, halfText: number): boolean {
  for (const l of labels) {
    const top = l.y - lineH / 2;
    if (y > top - halfText && y < top + l.h + halfText) return true;
  }
  return false;
}
