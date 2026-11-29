/**
 * Interval (resolution) strings: `<count><unit>` where unit is
 * T (ticks: bars of N trades), s (seconds), m (minutes), h (hours), D (days), W (weeks), M (months).
 * Examples: `100T`, `1s`, `5m`, `4h`, `1D`, `1W`, `3M`.
 */
export type IntervalUnit = 'T' | 's' | 'm' | 'h' | 'D' | 'W' | 'M';

export interface ParsedInterval {
  count: number;
  unit: IntervalUnit;
  /** Nominal duration in ms (months use 30.44 days). */
  ms: number;
  /** True for D, W and M. */
  isDaily: boolean;
  /** True for tick-count bars (no fixed duration; `ms` is a nominal estimate). */
  isTick: boolean;
}

const UNIT_MS: Record<IntervalUnit, number> = {
  // Nominal: one trade per 250 ms. Only used where a duration estimate is needed.
  T: 250,
  s: 1000,
  m: 60_000,
  h: 3_600_000,
  D: 86_400_000,
  W: 7 * 86_400_000,
  M: 30.4375 * 86_400_000,
};

export function parseInterval(interval: string): ParsedInterval {
  const m = /^(\d+)?\s*([TsmhDWM])$/.exec(interval.trim());
  if (!m) throw new Error(`Invalid interval "${interval}"`);
  const count = m[1] ? parseInt(m[1], 10) : 1;
  if (count <= 0) throw new Error(`Invalid interval "${interval}"`);
  const unit = m[2] as IntervalUnit;
  return { count, unit, ms: count * UNIT_MS[unit], isDaily: unit === 'D' || unit === 'W' || unit === 'M', isTick: unit === 'T' };
}

export function intervalToMs(interval: string): number {
  return parseInterval(interval).ms;
}

export function formatIntervalLabel(interval: string): string {
  const p = parseInterval(interval);
  switch (p.unit) {
    case 'T':
      return `${p.count}T`;
    case 's':
      return `${p.count}s`;
    case 'm':
      return `${p.count}m`;
    case 'h':
      return `${p.count}h`;
    case 'D':
      return p.count === 1 ? '1D' : `${p.count}D`;
    case 'W':
      return `${p.count}W`;
    case 'M':
      return `${p.count}M`;
  }
}
