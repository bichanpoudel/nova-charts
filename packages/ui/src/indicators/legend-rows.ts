import type { IndicatorLegendRow } from '@nova-charts/indicators';
import { liveValue, sameItems, type LiveValue } from '../chart/live-value';

export interface LegendState {
  rows: LiveValue<readonly IndicatorLegendRow[]>;
  /** Top of each pane in px, by pane index. */
  tops: LiveValue<readonly number[]>;
}

export const legendState = (): LegendState => ({ rows: liveValue<readonly IndicatorLegendRow[]>([], sameItems), tops: liveValue<readonly number[]>([], sameItems) });

function sameRow(a: IndicatorLegendRow, b: IndicatorLegendRow): boolean {
  return (
    a.id === b.id &&
    a.title === b.title &&
    a.hidden === b.hidden &&
    a.overlay === b.overlay &&
    a.paneIndex === b.paneIndex &&
    a.values.length === b.values.length &&
    a.values.every((v, i) => {
      const w = b.values[i]!;
      return v.text === w.text && v.color === w.color && v.title === w.title && v.hidden === w.hidden;
    })
  );
}

/** Keep the previous object of every row that reads the same, so unchanged rows are not rendered again. */
export function reuseRows(prev: readonly IndicatorLegendRow[], next: readonly IndicatorLegendRow[]): readonly IndicatorLegendRow[] {
  return next.map((r) => prev.find((p) => sameRow(p, r)) ?? r);
}
