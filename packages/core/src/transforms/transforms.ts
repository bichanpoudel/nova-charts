import type { BarColumns } from '../model/bar';

/**
 * Chart-type transforms: derive synthetic bars (Heikin Ashi, Renko, Line break,
 * Kagi, Range bars, Point & Figure) from regular OHLCV columns. Non-time-based
 * types stamp each output bar with the source time that completed it, plus a
 * millisecond offset when one source bar yields several (times stay strictly
 * increasing for the index-based time axis).
 */

class ColumnsBuilder {
  time: number[] = [];
  open: number[] = [];
  high: number[] = [];
  low: number[] = [];
  close: number[] = [];
  volume: number[] = [];
  private lastTime = -Infinity;

  push(t: number, o: number, h: number, l: number, c: number, v: number): void {
    const time = t <= this.lastTime ? this.lastTime + 1 : t;
    this.lastTime = time;
    this.time.push(time);
    this.open.push(o);
    this.high.push(h);
    this.low.push(l);
    this.close.push(c);
    this.volume.push(v);
  }

  /** Replace the last bar (used while a column/line is still growing). */
  setLast(o: number, h: number, l: number, c: number, vAdd: number): void {
    const i = this.time.length - 1;
    this.open[i] = o;
    this.high[i] = h;
    this.low[i] = l;
    this.close[i] = c;
    this.volume[i] = (this.volume[i] ?? 0) + vAdd;
  }

  get length(): number {
    return this.time.length;
  }

  build(): BarColumns {
    return {
      time: Float64Array.from(this.time),
      open: Float64Array.from(this.open),
      high: Float64Array.from(this.high),
      low: Float64Array.from(this.low),
      close: Float64Array.from(this.close),
      volume: Float64Array.from(this.volume),
      length: this.time.length,
    };
  }
}

const vol = (v: number): number => (Number.isFinite(v) ? v : 0);

/** Wilder ATR over the whole series, returned as the value at the last bar. */
export function averageTrueRange(src: BarColumns, length = 14): number {
  const n = src.length;
  if (n === 0) return NaN;
  let atr = NaN;
  for (let i = 0; i < n; i++) {
    const tr =
      i === 0
        ? src.high[i]! - src.low[i]!
        : Math.max(src.high[i]! - src.low[i]!, Math.abs(src.high[i]! - src.close[i - 1]!), Math.abs(src.low[i]! - src.close[i - 1]!));
    if (i < length) atr = i === 0 ? tr : (atr * i + tr) / (i + 1);
    else atr = (atr * (length - 1) + tr) / length;
  }
  return atr;
}

/** Round a box size to the instrument's tick grid (never below one tick). */
export function niceBoxSize(raw: number, minMove: number): number {
  if (!(raw > 0)) return minMove;
  return Math.max(minMove, Math.round(raw / minMove) * minMove);
}

export function heikinAshi(src: BarColumns): BarColumns {
  const n = src.length;
  const out: BarColumns = {
    time: src.time.slice(0, n),
    open: new Float64Array(n),
    high: new Float64Array(n),
    low: new Float64Array(n),
    close: new Float64Array(n),
    volume: src.volume.slice(0, n),
    length: n,
  };
  let pOpen = NaN;
  let pClose = NaN;
  for (let i = 0; i < n; i++) {
    const o = src.open[i]!;
    const h = src.high[i]!;
    const l = src.low[i]!;
    const c = src.close[i]!;
    const haClose = (o + h + l + c) / 4;
    const haOpen = i === 0 ? (o + c) / 2 : (pOpen + pClose) / 2;
    out.open[i] = haOpen;
    out.close[i] = haClose;
    out.high[i] = Math.max(h, haOpen, haClose);
    out.low[i] = Math.min(l, haOpen, haClose);
    pOpen = haOpen;
    pClose = haClose;
  }
  return out;
}

/** Close-based Renko. A reversal needs two boxes. */
export function renko(src: BarColumns, box: number): BarColumns {
  const b = new ColumnsBuilder();
  const n = src.length;
  if (n === 0 || !(box > 0)) return b.build();
  let base = Math.round(src.close[0]! / box) * box; // last brick close
  let dir = 0; // 1 up, -1 down, 0 none yet
  for (let i = 0; i < n; i++) {
    const c = src.close[i]!;
    const t = src.time[i]!;
    let v = vol(src.volume[i]!);
    for (;;) {
      if (dir >= 0 && c >= base + box) {
        b.push(t, base, base + box, base, base + box, v);
        base += box;
        dir = 1;
      } else if (dir <= 0 && c <= base - box) {
        b.push(t, base, base, base - box, base - box, v);
        base -= box;
        dir = -1;
      } else if (dir === 1 && c <= base - 2 * box) {
        // Reversal: the new brick starts one box below the last brick's close.
        b.push(t, base - box, base - box, base - 2 * box, base - 2 * box, v);
        base -= 2 * box;
        dir = -1;
      } else if (dir === -1 && c >= base + 2 * box) {
        b.push(t, base + box, base + 2 * box, base + box, base + 2 * box, v);
        base += 2 * box;
        dir = 1;
      } else break;
      v = 0;
    }
  }
  return b.build();
}

/** N-line break (default 3) on closes. */
export function lineBreak(src: BarColumns, lines = 3): BarColumns {
  const b = new ColumnsBuilder();
  const n = src.length;
  if (n === 0) return b.build();
  // Each line: [low, high, up]
  const hist: Array<[number, number, boolean]> = [];
  let ref = src.close[0]!;
  for (let i = 1; i < n; i++) {
    const c = src.close[i]!;
    const t = src.time[i]!;
    const v = vol(src.volume[i]!);
    if (hist.length === 0) {
      if (c === ref) continue;
      const up = c > ref;
      hist.push([Math.min(ref, c), Math.max(ref, c), up]);
      b.push(t, ref, Math.max(ref, c), Math.min(ref, c), c, v);
      continue;
    }
    const last = hist[hist.length - 1]!;
    const recent = hist.slice(-lines);
    const maxHigh = Math.max(...recent.map((h) => h[1]));
    const minLow = Math.min(...recent.map((h) => h[0]));
    if (last[2]) {
      if (c > last[1]) {
        hist.push([last[1], c, true]);
        b.push(t, last[1], c, last[1], c, v);
      } else if (c < minLow) {
        hist.push([c, last[0], false]);
        b.push(t, last[0], last[0], c, c, v);
      }
    } else if (c < last[0]) {
      hist.push([c, last[0], false]);
      b.push(t, last[0], last[0], c, c, v);
    } else if (c > maxHigh) {
      hist.push([last[1], c, true]);
      b.push(t, last[1], c, last[1], c, v);
    }
    ref = c;
  }
  return b.build();
}

/**
 * Kagi: one output bar per vertical segment (open = start, close = end).
 * The line reverses after moving `reversal` (absolute price) against the extreme.
 */
export function kagi(src: BarColumns, reversal: number): BarColumns {
  const b = new ColumnsBuilder();
  const n = src.length;
  if (n === 0 || !(reversal > 0)) return b.build();
  let start = src.close[0]!;
  let end = start;
  let dir = 0;
  for (let i = 1; i < n; i++) {
    const c = src.close[i]!;
    const t = src.time[i]!;
    const v = vol(src.volume[i]!);
    if (dir === 0) {
      if (Math.abs(c - start) >= reversal) {
        dir = c > start ? 1 : -1;
        end = c;
        b.push(t, start, Math.max(start, end), Math.min(start, end), end, v);
      }
      continue;
    }
    if ((dir === 1 && c > end) || (dir === -1 && c < end)) {
      end = c;
      b.setLast(start, Math.max(start, end), Math.min(start, end), end, v);
    } else if ((dir === 1 && end - c >= reversal) || (dir === -1 && c - end >= reversal)) {
      start = end;
      end = c;
      dir = -dir;
      b.push(t, start, Math.max(start, end), Math.min(start, end), end, v);
    } else if (b.length > 0) {
      b.setLast(start, Math.max(start, end), Math.min(start, end), end, v);
    }
  }
  return b.build();
}

/** Range bars: every completed bar spans exactly `range` from low to high. */
export function rangeBars(src: BarColumns, range: number): BarColumns {
  const b = new ColumnsBuilder();
  const n = src.length;
  if (n === 0 || !(range > 0)) return b.build();
  let o = NaN;
  let hi = NaN;
  let lo = NaN;
  const feed = (p: number, t: number, v: number): void => {
    if (Number.isNaN(o)) {
      o = hi = lo = p;
      b.push(t, p, p, p, p, v);
      return;
    }
    let add = v;
    for (;;) {
      if (p > hi) hi = p;
      if (p < lo) lo = p;
      if (hi - lo < range - 1e-12) {
        b.setLast(o, hi, lo, p, add);
        return;
      }
      // Complete the bar at the boundary in the direction of the move, then continue from there.
      const close = p >= hi ? lo + range : hi - range;
      if (p >= hi) hi = close;
      else lo = close;
      b.setLast(o, hi, lo, close, add);
      add = 0;
      o = hi = lo = close;
      b.push(t, close, close, close, close, 0);
    }
  };
  for (let i = 0; i < n; i++) {
    const t = src.time[i]!;
    const up = src.close[i]! >= src.open[i]!;
    // Approximate intrabar path: open, low, high, close for up bars; open, high, low, close for down bars.
    const path = up ? [src.open[i]!, src.low[i]!, src.high[i]!, src.close[i]!] : [src.open[i]!, src.high[i]!, src.low[i]!, src.close[i]!];
    feed(path[0]!, t, vol(src.volume[i]!));
    for (let k = 1; k < 4; k++) feed(path[k]!, t, 0);
  }
  return b.build();
}

/**
 * Point & Figure (high/low method). Each output bar is one column:
 * close > open for X (rising) columns, close < open for O columns.
 */
export function pointAndFigure(src: BarColumns, box: number, reversal = 3): BarColumns {
  const b = new ColumnsBuilder();
  const n = src.length;
  if (n === 0 || !(box > 0)) return b.build();
  const floorBox = (p: number): number => Math.floor(p / box + 1e-9) * box;
  const ceilBox = (p: number): number => Math.ceil(p / box - 1e-9) * box;
  let dir = 0;
  let top = 0;
  let bottom = 0;
  const anchor = floorBox(src.close[0]!);
  for (let i = 0; i < n; i++) {
    const h = src.high[i]!;
    const l = src.low[i]!;
    const t = src.time[i]!;
    const v = vol(src.volume[i]!);
    if (dir === 0) {
      if (floorBox(h) >= anchor + box) {
        dir = 1;
        bottom = anchor;
        top = floorBox(h);
        b.push(t, bottom, top, bottom, top, v);
      } else if (ceilBox(l) <= anchor - box) {
        dir = -1;
        top = anchor;
        bottom = ceilBox(l);
        b.push(t, top, top, bottom, bottom, v);
      }
      continue;
    }
    if (dir === 1) {
      if (floorBox(h) > top) {
        top = floorBox(h);
        b.setLast(bottom, top, bottom, top, v);
      } else if (ceilBox(l) <= top - reversal * box) {
        dir = -1;
        const newTop = top - box;
        bottom = ceilBox(l);
        top = newTop;
        b.push(t, top, top, bottom, bottom, v);
      }
    } else if (ceilBox(l) < bottom) {
      bottom = ceilBox(l);
      b.setLast(top, top, bottom, bottom, v);
    } else if (floorBox(h) >= bottom + reversal * box) {
      dir = 1;
      const newBottom = bottom + box;
      top = floorBox(h);
      bottom = newBottom;
      b.push(t, bottom, top, bottom, top, v);
    }
  }
  return b.build();
}
