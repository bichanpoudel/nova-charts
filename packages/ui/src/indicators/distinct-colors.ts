import { getIndicator, type IndicatorInstance } from '@nova-charts/indicators';

/** Line colours handed out when an indicator's own colour is already on the price pane. */
const PALETTE = ['#2962ff', '#00bcd4', '#ffb300', '#ab47bc', '#43a047', '#ff6d00', '#e91e63'];

function overlayColors(type: string, overrides: IndicatorInstance['colors']): string[] {
  const def = getIndicator(type);
  return def?.overlay ? def.plots.map((p) => (overrides?.[p.key] ?? p.color).toLowerCase()) : [];
}

/**
 * Colour overrides for a new overlay so its lines differ from the ones already drawn (two moving
 * averages would otherwise be the same orange). Plots that share a colour keep sharing one.
 * Undefined when nothing clashes, or for indicators whose colours carry meaning (more than three
 * plots, or up/down pairs).
 */
export function distinctColors(type: string, onChart: readonly IndicatorInstance[]): Record<string, string> | undefined {
  const def = getIndicator(type);
  if (!def?.overlay || def.plots.length > 3 || def.plots.some((p) => p.color2)) return undefined;
  const used = new Set(onChart.flatMap((i) => overlayColors(i.type, i.colors)));
  const own = new Set(def.plots.map((p) => p.color.toLowerCase()));
  const swap = new Map<string, string>();
  for (const c of own) {
    if (!used.has(c)) continue;
    const free = PALETTE.find((x) => !used.has(x) && !own.has(x) && ![...swap.values()].includes(x));
    if (free) swap.set(c, free);
  }
  if (!swap.size) return undefined;
  return Object.fromEntries(def.plots.flatMap((p) => (swap.has(p.color.toLowerCase()) ? [[p.key, swap.get(p.color.toLowerCase())!]] : [])));
}
