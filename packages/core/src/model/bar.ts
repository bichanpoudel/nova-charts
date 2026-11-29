/** A single OHLCV bar. `time` is the bar open time in UTC milliseconds. */
export interface Bar {
  time: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume?: number;
}

/** Columnar bar data, the fast path for large datasets. All arrays share `length`. */
export interface BarColumns {
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
  length: number;
}

export type UpdateResult = 'append' | 'replace' | 'ignored';
