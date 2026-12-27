/**
 * Tail updates: re-running an indicator after a live tick without touching settled bars.
 *
 * An indicator marked `incremental` is a fixed sequence of calls to the primitives in `math.ts`.
 * A `Tail` remembers the output of every call. On the next run the same calls arrive in the same
 * order, so each one keeps its settled values and continues from the bar that was last in the
 * previous run. Recursive primitives continue from their previous output or from a saved state,
 * through the same floating-point operations as a full run, so the result is bit-for-bit equal.
 *
 * Valid only while the bars before the previously last one are unchanged; the caller checks that.
 */
import type { BarColumns } from '@nova-charts/core';

type Arr = Float64Array;

/** One primitive call: its output, where to start writing, and state saved before the last bar. */
export interface Work<S = unknown> {
  tag: string;
  o: Arr;
  from: number;
  state: S | null;
}

/** The calls did not match the previous run, or one cannot continue: a full run is needed. */
export class TailMismatch extends Error {}

/** Resize a view, keeping its values. Extends in place while the memory behind it has room. */
function extend(a: Arr, n: number): Arr {
  if (a.length === n) return a;
  if ((a.byteOffset + n * 8) <= a.buffer.byteLength) return new Float64Array(a.buffer, a.byteOffset, n);
  const o = roomy(n);
  o.set(a);
  return o;
}
/** Zeroed array with spare memory behind it for bars to come. */
const roomy = (n: number): Arr => new Float64Array(n + 64 + (n >> 5)).subarray(0, n);

/** Columns that depend only on the bars (sources, times, constants), shared by all indicators of a chart. */
export class SharedColumns {
  private readonly cols = new Map<string, { o: Arr; version: number }>();

  /** Forget columns with a changed bar before their last one. */
  invalidate(from: number): void {
    for (const [k, c] of this.cols) if (from < c.o.length - 1) this.cols.delete(k);
  }

  /** The column for bars of this length and version; `fill` writes from an index to the end. */
  get(key: string, n: number, version: number, fill: (o: Arr, from: number) => void): Arr {
    let c = this.cols.get(key);
    if (!c) {
      c = { o: roomy(n), version };
      this.cols.set(key, c);
      fill(c.o, 0);
    } else if (c.version !== version || c.o.length !== n) {
      const from = Math.max(0, c.o.length - 1);
      c.o = extend(c.o, n);
      c.version = version;
      fill(c.o, from);
    }
    return c.o;
  }
}

export class Tail {
  private works: Work[] = [];
  private k = 0;
  private from = 0;
  private n = 0;
  private bars: BarColumns | null = null;

  constructor(
    private readonly shared: SharedColumns,
  ) {}

  /** Run `f` on `bars`: from scratch, or continuing the previous run (`resume`). */
  run<T>(bars: BarColumns, version: number, resume: boolean, f: () => T): T {
    const outer = active;
    this.from = resume ? Math.max(0, this.n - 1) : 0;
    if (!resume) this.works = [];
    this.resume = resume;
    this.k = 0;
    this.n = bars.length;
    this.bars = bars;
    this.version = version;
    activate(this);
    try {
      const r = f();
      if (this.k !== this.works.length) throw new TailMismatch('different calls');
      return r;
    } finally {
      active = outer;
      this.bars = null;
    }
  }
  private resume = false;
  private version = 0;

  open(tag: string, n: number): Work {
    if (n !== this.n) throw new TailMismatch('array length differs from the bars');
    const i = this.k++;
    if (!this.resume) return (this.works[i] = { tag, o: roomy(n), from: 0, state: null });
    const w = this.works[i];
    if (!w || w.tag !== tag) throw new TailMismatch('different calls');
    w.o = extend(w.o, n);
    w.from = this.from;
    return w;
  }

  column(key: string, b: BarColumns, f: (i: number) => number): Arr | null {
    if (b !== this.bars) return null;
    return this.shared.get(key, b.length, this.version, (o, from) => {
      for (let i = from; i < o.length; i++) o[i] = f(i);
    });
  }

  get resuming(): boolean {
    return this.resume;
  }
}

let active: Tail | null = null;
const activate = (t: Tail): void => void (active = t);

/** Start a primitive: a fresh zeroed output, or the previous one to continue. */
export function open<S>(tag: string, n: number): Work<S> {
  return (active ? active.open(tag, n) : { tag, o: new Float64Array(n), from: 0, state: null }) as Work<S>;
}
/** As `open`, with NaN from the starting index on. */
export function openNaN<S>(tag: string, n: number): Work<S> {
  const w = open<S>(tag, n);
  w.o.fill(NaN, w.from);
  return w;
}
/** A per-bar function of the bars alone, shared between indicators when possible. */
export function barColumn(key: string, b: BarColumns, f: (i: number) => number): Arr {
  const c = active?.column(key, b, f);
  if (c) return c;
  const w = open(key, b.length);
  for (let i = w.from; i < b.length; i++) w.o[i] = f(i);
  return w.o;
}
/** Called by primitives that read later bars: their settled values can still change. */
export function needsFullRun(): void {
  if (active?.resuming) throw new TailMismatch('reads later bars');
}
