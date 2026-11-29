import type { TimeZoneResolver } from './timezone';

/**
 * Each bar gets a "weight": the most significant calendar boundary crossed
 * between the previous bar and this one (in the display time zone). Tick
 * selection picks the heaviest bars that fit, which gives natural labels
 * (years > months > days > hours ...) and skips non-trading gaps for free.
 */
export const TickWeight = {
  None: 0,
  Second1: 10,
  Second5: 12,
  Second15: 14,
  Second30: 16,
  Minute1: 20,
  Minute5: 22,
  Minute15: 24,
  Minute30: 26,
  Hour1: 30,
  Hour3: 32,
  Hour6: 34,
  Hour12: 36,
  Day: 50,
  Month: 60,
  Year: 70,
} as const;
export type TickWeightValue = (typeof TickWeight)[keyof typeof TickWeight];

/** Heaviest first. */
export const WEIGHT_LEVELS: readonly number[] = [
  TickWeight.Year,
  TickWeight.Month,
  TickWeight.Day,
  TickWeight.Hour12,
  TickWeight.Hour6,
  TickWeight.Hour3,
  TickWeight.Hour1,
  TickWeight.Minute30,
  TickWeight.Minute15,
  TickWeight.Minute5,
  TickWeight.Minute1,
  TickWeight.Second30,
  TickWeight.Second15,
  TickWeight.Second5,
  TickWeight.Second1,
];

const DAY = 86_400_000;
const INTRADAY_UNITS: ReadonlyArray<readonly [number, number]> = [
  [12 * 3_600_000, TickWeight.Hour12],
  [6 * 3_600_000, TickWeight.Hour6],
  [3 * 3_600_000, TickWeight.Hour3],
  [3_600_000, TickWeight.Hour1],
  [30 * 60_000, TickWeight.Minute30],
  [15 * 60_000, TickWeight.Minute15],
  [5 * 60_000, TickWeight.Minute5],
  [60_000, TickWeight.Minute1],
  [30_000, TickWeight.Second30],
  [15_000, TickWeight.Second15],
  [5_000, TickWeight.Second5],
  [1_000, TickWeight.Second1],
];

const scratchA = new Date(0);
const scratchB = new Date(0);

/** Weight of a bar at local time `cur` given the previous bar's local time. */
export function weightBetween(prevLocal: number, curLocal: number): number {
  const dPrev = Math.floor(prevLocal / DAY);
  const dCur = Math.floor(curLocal / DAY);
  if (dPrev !== dCur) {
    scratchA.setTime(prevLocal);
    scratchB.setTime(curLocal);
    if (scratchA.getUTCFullYear() !== scratchB.getUTCFullYear()) return TickWeight.Year;
    if (scratchA.getUTCMonth() !== scratchB.getUTCMonth()) return TickWeight.Month;
    return TickWeight.Day;
  }
  for (const [unit, w] of INTRADAY_UNITS) {
    if (Math.floor(prevLocal / unit) !== Math.floor(curLocal / unit)) return w;
  }
  return TickWeight.None;
}

/**
 * Compute weights for `times[from..length)` into `out` (which must be large enough).
 * The first bar is weighed against the instant 1 ms before it.
 */
export function computeWeights(
  times: Float64Array,
  length: number,
  tz: TimeZoneResolver,
  out: Uint8Array,
  from = 0,
): void {
  let prevLocal = from > 0 ? tz.toLocal(times[from - 1]!) : NaN;
  for (let i = from; i < length; i++) {
    const t = times[i]!;
    const local = tz.toLocal(t);
    out[i] = Number.isNaN(prevLocal) ? weightBetween(local - 1, local) : weightBetween(prevLocal, local);
    prevLocal = local;
  }
}
