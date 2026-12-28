import type { Bar } from '@nova-charts/core';
import { liveValue, type LiveValue } from './live-value';

/** The bar shown in a chart's header, with the close before it. */
export interface BarReadout {
  bar: Bar | null;
  prev: number | null;
}

/** Bars come out of the columnar store as new objects each time: compare their numbers (NaN equals NaN). */
export function sameReadout(a: BarReadout, b: BarReadout): boolean {
  if (!Object.is(a.prev, b.prev)) return false;
  const x = a.bar;
  const y = b.bar;
  if (!x || !y) return x === y;
  return x.time === y.time && Object.is(x.open, y.open) && Object.is(x.high, y.high) && Object.is(x.low, y.low) && Object.is(x.close, y.close) && Object.is(x.volume, y.volume);
}

export const barReadout = (): LiveValue<BarReadout> => liveValue<BarReadout>({ bar: null, prev: null }, sameReadout);
