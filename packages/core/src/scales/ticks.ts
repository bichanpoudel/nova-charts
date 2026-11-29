const NICE = [1, 2, 2.5, 5, 10];

/** A "nice" step (1, 2, 2.5, 5 x 10^k) giving roughly `targetCount` intervals over `span`. */
export function niceStep(span: number, targetCount: number): number {
  if (!(span > 0) || !(targetCount > 0)) return 1;
  const raw = span / targetCount;
  const mag = Math.pow(10, Math.floor(Math.log10(raw)));
  const norm = raw / mag;
  for (const n of NICE) if (norm <= n + 1e-9) return n * mag;
  return 10 * mag;
}

/** Multiples of `step` within [min, max]. */
export function stepTicks(min: number, max: number, step: number, maxCount = 1000): number[] {
  const out: number[] = [];
  if (!(step > 0) || !(max >= min)) return out;
  const start = Math.ceil(min / step - 1e-9);
  const end = Math.floor(max / step + 1e-9);
  if (end - start > maxCount) return out;
  for (let k = start; k <= end; k++) {
    // Re-round to kill floating point noise like 0.30000000000000004.
    out.push(roundTo(k * step, step));
  }
  return out;
}

export function roundTo(v: number, step: number): number {
  const decimals = Math.max(0, -Math.floor(Math.log10(step)) + 2);
  return Number(v.toFixed(Math.min(12, decimals)));
}

/** Number of decimals needed to represent multiples of `step`. */
export function decimalsForStep(step: number): number {
  if (!(step > 0)) return 0;
  for (let p = 0; p <= 10; p++) {
    const scaled = step * Math.pow(10, p);
    if (Math.abs(Math.round(scaled) - scaled) < 1e-7) return p;
  }
  return 10;
}

/** 1-2-5 sequence of values within [min, max] (for log scales spanning decades). */
export function logTicks(min: number, max: number, mantissas: readonly number[] = [1, 2, 5]): number[] {
  const out: number[] = [];
  if (!(min > 0) || !(max > min)) return out;
  const k0 = Math.floor(Math.log10(min));
  const k1 = Math.ceil(Math.log10(max));
  for (let k = k0; k <= k1; k++) {
    const p = Math.pow(10, k);
    for (const m of mantissas) {
      const v = Number((m * p).toPrecision(6));
      if (v >= min && v <= max) out.push(v);
    }
  }
  return out;
}
