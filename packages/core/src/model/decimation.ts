import type { BarStore } from './bar-store';

/**
 * Per-zoom-level min/max decimation of a BarStore.
 *
 * Buckets hold `k` consecutive bars and are aligned to absolute bar indices
 * (bucket b = bars [b*k, b*k + k - 1]). Because the alignment does not depend
 * on the scroll position, panning never changes which bars share a pixel
 * column, so dense charts do not shimmer, and each zoom level is computed once.
 */
export interface Buckets {
  readonly k: number;
  /** Number of valid buckets. */
  readonly n: number;
  readonly open: Float64Array;
  readonly high: Float64Array;
  readonly low: Float64Array;
  readonly close: Float64Array;
  /** Close of the first bar (for M4 line decimation). */
  readonly firstClose: Float64Array;
  readonly minClose: Float64Array;
  readonly maxClose: Float64Array;
  /** 1 when the min close occurs before the max close. */
  readonly minFirst: Uint8Array;
  readonly maxVolume: Float64Array;
  /** Direction (close >= open) of the bar with the max volume. */
  readonly volumeUp: Uint8Array;
  /** Direction of the max-close bar vs its previous close (columns series). */
  readonly closeUp: Uint8Array;
}

interface Entry {
  k: number;
  /** Buckets that are final (complete and unchanged). */
  valid: number;
  /** Buckets computed, including a trailing partial one. */
  built: number;
  cap: number;
  open: Float64Array;
  high: Float64Array;
  low: Float64Array;
  close: Float64Array;
  firstClose: Float64Array;
  minClose: Float64Array;
  maxClose: Float64Array;
  minFirst: Uint8Array;
  maxVolume: Float64Array;
  volumeUp: Uint8Array;
  closeUp: Uint8Array;
  lastUsed: number;
}

const MAX_LEVELS = 6;
let clock = 0;

export class Decimator {
  private readonly store: BarStore;
  private readonly entries = new Map<number, Entry>();

  constructor(store: BarStore) {
    this.store = store;
    store.onChange((from, kind) => this.invalidate(from, kind === 'reset' && from === 0));
  }

  /** Invalidate buckets that contain index `from` or later (call on data change). */
  invalidate(from: number, reset: boolean): void {
    if (reset) {
      this.entries.clear();
      return;
    }
    for (const e of this.entries.values()) e.valid = Math.min(e.valid, Math.floor(from / e.k));
  }

  /** Buckets of size k, valid at least up to the bucket containing `upTo`. */
  get(k: number, upTo: number): Buckets {
    let e = this.entries.get(k);
    const st = this.store;
    const needed = Math.ceil(st.length / k);
    if (!e) {
      if (this.entries.size >= MAX_LEVELS) this.evict();
      e = alloc(k, needed);
      this.entries.set(k, e);
    } else if (e.cap < needed) {
      e = grow(e, needed);
      this.entries.set(k, e);
    }
    e.lastUsed = ++clock;
    const target = Math.min(needed, Math.floor(Math.min(upTo, st.length - 1) / k) + 1);
    if (e.valid < target) build(e, st, e.valid, target);
    // After build, buckets [0, target) are computed (built >= target).
    return { ...e, n: target };
  }

  private evict(): void {
    let oldest: Entry | null = null;
    for (const e of this.entries.values()) if (!oldest || e.lastUsed < oldest.lastUsed) oldest = e;
    if (oldest) this.entries.delete(oldest.k);
  }
}

function alloc(k: number, cap: number): Entry {
  const c = Math.max(16, cap);
  return {
    k,
    valid: 0,
    built: 0,
    cap: c,
    open: new Float64Array(c),
    high: new Float64Array(c),
    low: new Float64Array(c),
    close: new Float64Array(c),
    firstClose: new Float64Array(c),
    minClose: new Float64Array(c),
    maxClose: new Float64Array(c),
    minFirst: new Uint8Array(c),
    maxVolume: new Float64Array(c),
    volumeUp: new Uint8Array(c),
    closeUp: new Uint8Array(c),
    lastUsed: 0,
  };
}

function grow(e: Entry, needed: number): Entry {
  const n = alloc(e.k, Math.max(needed, Math.ceil(e.cap * 1.5)));
  n.valid = e.valid;
  n.built = e.built;
  for (const key of ['open', 'high', 'low', 'close', 'firstClose', 'minClose', 'maxClose', 'minFirst', 'maxVolume', 'volumeUp', 'closeUp'] as const) {
    (n[key] as Float64Array | Uint8Array).set(e[key] as Float64Array & Uint8Array);
  }
  return n;
}

function build(e: Entry, st: BarStore, fromBucket: number, toBucket: number): void {
  const k = e.k;
  const n = st.length;
  const { open, high, low, close, volume } = st;
  for (let b = fromBucket; b < toBucket; b++) {
    const i0 = b * k;
    const i1 = Math.min(n, i0 + k);
    let hi = -Infinity;
    let lo = Infinity;
    let cMin = Infinity;
    let cMax = -Infinity;
    let iMin = i0;
    let iMax = i0;
    let vMax = -Infinity;
    let vUp = 1;
    for (let i = i0; i < i1; i++) {
      const h = high[i]!;
      const l = low[i]!;
      const c = close[i]!;
      if (h > hi) hi = h;
      if (l < lo) lo = l;
      if (c < cMin) {
        cMin = c;
        iMin = i;
      }
      if (c > cMax) {
        cMax = c;
        iMax = i;
      }
      const v = volume[i]!;
      if (v > vMax) {
        vMax = v;
        vUp = c >= open[i]! ? 1 : 0;
      }
    }
    e.open[b] = open[i0]!;
    e.high[b] = hi;
    e.low[b] = lo;
    e.close[b] = close[i1 - 1]!;
    e.firstClose[b] = close[i0]!;
    e.minClose[b] = cMin;
    e.maxClose[b] = cMax;
    e.minFirst[b] = iMin <= iMax ? 1 : 0;
    e.maxVolume[b] = vMax;
    e.volumeUp[b] = vUp;
    e.closeUp[b] = iMax === 0 || close[iMax]! >= close[iMax - 1]! ? 1 : 0;
  }
  e.valid = toBucket;
  e.built = toBucket;
  // The last bucket may be partial: rebuild it when more bars arrive.
  if (n % k !== 0 && toBucket === Math.ceil(n / k)) e.valid = toBucket - 1;
}

/** Bars per bucket for a bar spacing in device pixels. */
export function bucketSize(spacingDevicePx: number): number {
  return Math.max(1, Math.ceil(1 / spacingDevicePx));
}

const shared = new WeakMap<BarStore, Decimator>();

/** One decimator per store, shared by every series that draws from it. */
export function decimatorFor(store: BarStore): Decimator {
  let d = shared.get(store);
  if (!d) {
    d = new Decimator(store);
    shared.set(store, d);
  }
  return d;
}
