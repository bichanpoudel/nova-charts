/** Format a price with fixed precision (no grouping, so axis labels stay uniform). */
export function formatPrice(value: number, precision: number): string {
  if (!Number.isFinite(value)) return '—';
  return value.toFixed(Math.max(0, Math.min(12, precision)));
}

/** Compact number: 1.23K, 4.5M, 7.8B. */
export function formatCompact(value: number): string {
  if (!Number.isFinite(value)) return '—';
  const a = Math.abs(value);
  const sign = value < 0 ? '-' : '';
  if (a >= 1e12) return `${sign}${trim(a / 1e12)}T`;
  if (a >= 1e9) return `${sign}${trim(a / 1e9)}B`;
  if (a >= 1e6) return `${sign}${trim(a / 1e6)}M`;
  if (a >= 1e3) return `${sign}${trim(a / 1e3)}K`;
  return `${sign}${trim(a)}`;
}

function trim(v: number): string {
  const s = v >= 100 ? v.toFixed(0) : v >= 10 ? v.toFixed(1) : v.toFixed(2);
  return s.includes('.') ? s.replace(/\.?0+$/, '') : s;
}

export function formatPercent(value: number, precision = 2): string {
  if (!Number.isFinite(value)) return '—';
  return `${value > 0 ? '+' : ''}${value.toFixed(precision)}%`;
}

/** Guess display precision from a sample of prices (max decimals, capped at 8). */
export function detectPrecision(values: Float64Array, length: number, sample = 200): number {
  let best = 0;
  const step = Math.max(1, Math.floor(length / sample));
  for (let i = 0; i < length; i += step) {
    const v = values[i]!;
    if (!Number.isFinite(v)) continue;
    let p = 0;
    let x = Math.abs(v);
    while (p < 8 && Math.abs(Math.round(x) - x) > 1e-9 * Math.max(1, x)) {
      x *= 10;
      p++;
    }
    if (p > best) best = p;
  }
  return best;
}
