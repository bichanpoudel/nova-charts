import type { Bar, BarColumns, UpdateResult } from './bar';

/**
 * `fromIndex` is the first index that may have changed: bars before it are the same as before the
 * event, for every kind. (A reset that only re-delivers known history therefore has fromIndex > 0.)
 */
export type BarStoreListener = (fromIndex: number, kind: 'reset' | 'append' | 'replace') => void;

/**
 * Columnar, growable OHLCV storage backed by Float64Arrays.
 * Columnar layout keeps hot loops cache friendly and allocation free, and the
 * arrays can be transferred to workers without copying.
 */
export class BarStore implements BarColumns {
  time: Float64Array;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  volume: Float64Array;
  length = 0;
  /** Incremented on every mutation. */
  version = 0;
  /** `version` of the last change that reached further back than the bar that was last at the time. */
  historyVersion = 0;
  private listeners: BarStoreListener[] = [];

  constructor(capacity = 0) {
    this.time = new Float64Array(capacity);
    this.open = new Float64Array(capacity);
    this.high = new Float64Array(capacity);
    this.low = new Float64Array(capacity);
    this.close = new Float64Array(capacity);
    this.volume = new Float64Array(capacity);
  }

  get capacity(): number {
    return this.time.length;
  }

  onChange(listener: BarStoreListener): () => void {
    this.listeners.push(listener);
    return () => {
      this.listeners = this.listeners.filter((l) => l !== listener);
    };
  }

  private emit(from: number, kind: 'reset' | 'append' | 'replace', prevLength: number): void {
    this.version++;
    if (from < prevLength - 1 || this.length < prevLength) this.historyVersion = this.version;
    for (const l of this.listeners) l(from, kind);
  }

  private ensureCapacity(required: number): void {
    if (required <= this.capacity) return;
    const cap = Math.max(required, Math.ceil(this.capacity * 1.5) + 64);
    const grow = (a: Float64Array): Float64Array => {
      const n = new Float64Array(cap);
      n.set(a.subarray(0, this.length));
      return n;
    };
    this.time = grow(this.time);
    this.open = grow(this.open);
    this.high = grow(this.high);
    this.low = grow(this.low);
    this.close = grow(this.close);
    this.volume = grow(this.volume);
  }

  /** Replace all data. Bars must be sorted by time; duplicate times keep the last bar. */
  setBars(bars: readonly Bar[]): void {
    const prev = this.length;
    this.length = 0;
    this.ensureCapacity(bars.length);
    let n = 0;
    for (let i = 0; i < bars.length; i++) {
      const b = bars[i] as Bar;
      if (n > 0 && b.time <= this.time[n - 1]!) {
        if (b.time === this.time[n - 1]) n--;
        else continue; // out of order: drop
      }
      this.time[n] = b.time;
      this.open[n] = b.open;
      this.high[n] = b.high;
      this.low[n] = b.low;
      this.close[n] = b.close;
      this.volume[n] = b.volume ?? NaN;
      n++;
    }
    this.length = n;
    this.emit(0, 'reset', prev);
  }

  /**
   * Replace all data from columns. Sorted input is adopted zero-copy; unsorted
   * or duplicate times are repaired (sorted, last duplicate wins) into new arrays.
   */
  setColumns(cols: BarColumns): void {
    if (!isStrictlyIncreasing(cols.time, cols.length)) cols = repairColumns(cols);
    const prev = this.length;
    const same = this.commonPrefix(cols);
    this.adopt(cols);
    this.emit(same, 'reset', prev);
  }

  /**
   * Replace the bars from `from` on, adopting the columns zero-copy. The caller guarantees that
   * `cols` holds the current bars before `from` (it may be the same memory, extended in place).
   * Emits 'append' when the store grew, else 'replace'. Anything else is handled as setColumns.
   */
  setTail(cols: BarColumns, from: number): void {
    const prev = this.length;
    let ok = prev > 0 && cols.length >= prev && from >= 0 && from <= prev && from < cols.length;
    for (let i = Math.max(1, from); ok && i < cols.length; i++) ok = cols.time[i]! > cols.time[i - 1]!;
    if (!ok) {
      this.setColumns(cols);
      return;
    }
    this.adopt(cols);
    this.emit(from, cols.length > prev ? 'append' : 'replace', prev);
  }

  private adopt(cols: BarColumns): void {
    this.time = cols.time;
    this.open = cols.open;
    this.high = cols.high;
    this.low = cols.low;
    this.close = cols.close;
    this.volume = cols.volume;
    this.length = cols.length;
  }

  /** How many leading bars of `cols` equal the current ones (0 when that cannot be known or is of no use). */
  private commonPrefix(cols: BarColumns): number {
    let n = this.length;
    if (n === 0 || cols.length < n) return 0;
    for (const k of COLUMNS) {
      const a = this[k];
      const b = cols[k];
      // Shared memory may have been edited in place, so comparing it proves nothing.
      if (a.buffer === b.buffer) return 0;
      let i = 0;
      while (i < n && (a[i] === b[i] || (a[i] !== a[i] && b[i] !== b[i]))) i++;
      n = i;
      if (n === 0) return 0;
    }
    return n;
  }

  /** Append a new bar or replace the last one when the time matches. */
  update(bar: Bar): UpdateResult {
    const n = this.length;
    if (n > 0) {
      const lastTime = this.time[n - 1]!;
      if (bar.time === lastTime) {
        this.write(n - 1, bar);
        this.emit(n - 1, 'replace', n);
        return 'replace';
      }
      if (bar.time < lastTime) return 'ignored';
    }
    this.ensureCapacity(n + 1);
    this.write(n, bar);
    this.length = n + 1;
    this.emit(n, 'append', n);
    return 'append';
  }

  private write(i: number, b: Bar): void {
    this.time[i] = b.time;
    this.open[i] = b.open;
    this.high[i] = b.high;
    this.low[i] = b.low;
    this.close[i] = b.close;
    this.volume[i] = b.volume ?? NaN;
  }

  at(i: number): Bar | undefined {
    if (i < 0 || i >= this.length) return undefined;
    return {
      time: this.time[i]!,
      open: this.open[i]!,
      high: this.high[i]!,
      low: this.low[i]!,
      close: this.close[i]!,
      volume: this.volume[i]!,
    };
  }

  last(): Bar | undefined {
    return this.at(this.length - 1);
  }

  /** First index whose time is >= t (may equal length). */
  lowerBound(t: number): number {
    let lo = 0;
    let hi = this.length;
    const a = this.time;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (a[mid]! < t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** First index whose time is > t (may equal length). */
  upperBound(t: number): number {
    let lo = 0;
    let hi = this.length;
    const a = this.time;
    while (lo < hi) {
      const mid = (lo + hi) >>> 1;
      if (a[mid]! <= t) lo = mid + 1;
      else hi = mid;
    }
    return lo;
  }

  /** Index of the bar containing `t` (last bar with time <= t), or -1. */
  indexAtOrBefore(t: number): number {
    return this.upperBound(t) - 1;
  }

  /** Independent copy of the data as columns (trimmed to length). */
  toColumnsCopy(): BarColumns {
    const n = this.length;
    return {
      time: this.time.slice(0, n),
      open: this.open.slice(0, n),
      high: this.high.slice(0, n),
      low: this.low.slice(0, n),
      close: this.close.slice(0, n),
      volume: this.volume.slice(0, n),
      length: n,
    };
  }

  toArray(): Bar[] {
    const out: Bar[] = new Array(this.length);
    for (let i = 0; i < this.length; i++) out[i] = this.at(i) as Bar;
    return out;
  }
}

const COLUMNS = ['time', 'close', 'open', 'high', 'low', 'volume'] as const;

function isStrictlyIncreasing(t: Float64Array, n: number): boolean {
  for (let i = 1; i < n; i++) if (!(t[i]! > t[i - 1]!)) return false;
  return true;
}

/** Stable sort by time; for equal times the later input row wins. NaN times are dropped. */
function repairColumns(c: BarColumns): BarColumns {
  const idx: number[] = [];
  for (let i = 0; i < c.length; i++) if (Number.isFinite(c.time[i]!)) idx.push(i);
  idx.sort((a, b) => c.time[a]! - c.time[b]! || a - b);
  const keep: number[] = [];
  for (const i of idx) {
    if (keep.length > 0 && c.time[keep[keep.length - 1]!] === c.time[i]) keep[keep.length - 1] = i;
    else keep.push(i);
  }
  const pick = (src: Float64Array): Float64Array => {
    const out = new Float64Array(keep.length);
    for (let k = 0; k < keep.length; k++) out[k] = src[keep[k]!]!;
    return out;
  };
  return {
    time: pick(c.time),
    open: pick(c.open),
    high: pick(c.high),
    low: pick(c.low),
    close: pick(c.close),
    volume: pick(c.volume),
    length: keep.length,
  };
}
