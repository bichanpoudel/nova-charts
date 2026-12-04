import type { Chart, DrawContext } from '@nova-charts/core';

export type AlertCondition = 'crosses' | 'crosses-up' | 'crosses-down' | 'above' | 'below';

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  price: number;
  /** Fire once and then deactivate, or every time the condition is met (at most once per minute). */
  once: boolean;
  active: boolean;
  message: string;
  createdAt: number;
  triggeredAt?: number;
}

export const CONDITION_LABEL: Record<AlertCondition, string> = {
  crosses: 'Crosses',
  'crosses-up': 'Crosses up',
  'crosses-down': 'Crosses down',
  above: 'Is above',
  below: 'Is below',
};

/** Pure check, exported for tests. `prev` is the previous price (NaN on the first tick). */
export function alertHit(a: Pick<PriceAlert, 'condition' | 'price'>, prev: number, cur: number): boolean {
  const p = a.price;
  switch (a.condition) {
    case 'above':
      return cur > p;
    case 'below':
      return cur < p;
    case 'crosses-up':
      return Number.isFinite(prev) && prev < p && cur >= p;
    case 'crosses-down':
      return Number.isFinite(prev) && prev > p && cur <= p;
    default:
      return Number.isFinite(prev) && ((prev < p && cur >= p) || (prev > p && cur <= p));
  }
}

/** Dashed price lines with a bell label for a chart's active alerts. */
export function paintAlertLines(ctx: DrawContext, chart: Chart, alerts: readonly PriceAlert[], symbol: string): void {
  const pane = chart.pane(0);
  if (!pane) return;
  const x0 = chart.paneLeft();
  const w = chart.timeScale().width;
  const font = '12px system-ui, sans-serif';
  for (const a of alerts) {
    if (!a.active || a.symbol !== symbol) continue;
    const y = chart.priceToY(a.price, 0);
    if (!Number.isFinite(y) || y < pane.top || y > pane.top + pane.height) continue;
    ctx.hLine(y, x0, x0 + w, { color: 'rgba(247,181,0,0.85)', width: 1, dash: [5, 4] });
    const label = `⏰ ${CONDITION_LABEL[a.condition]} ${a.price}`;
    const tw = ctx.measureText(label, font) + 12;
    ctx.roundRect(x0 + w - tw - 6, y - 10, tw, 20, 4, 'rgba(247,181,0,0.95)');
    ctx.text(label, x0 + w - tw / 2 - 6, y, { color: '#1b1b1b', font, align: 'center', baseline: 'middle' });
  }
}
