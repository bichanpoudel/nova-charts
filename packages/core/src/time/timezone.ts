const QUARTER_HOUR = 15 * 60_000;

/**
 * Resolves UTC offsets for an IANA time zone, DST-correct.
 * Offsets are cached per 15-minute bucket (every real-world transition falls on one).
 */
export class TimeZoneResolver {
  readonly timeZone: string;
  private readonly fmt: Intl.DateTimeFormat | null;
  private readonly cache = new Map<number, number>();
  private readonly fixedOffset: number | null;

  constructor(timeZone: string) {
    this.timeZone = timeZone;
    if (timeZone === 'UTC' || timeZone === 'Etc/UTC' || timeZone === 'GMT') {
      this.fixedOffset = 0;
      this.fmt = null;
    } else {
      this.fixedOffset = null;
      // Throws RangeError for unknown zones: callers should validate with isValidTimeZone.
      this.fmt = new Intl.DateTimeFormat('en-US', {
        timeZone: timeZone === 'local' ? undefined : timeZone,
        hourCycle: 'h23',
        year: 'numeric',
        month: 'numeric',
        day: 'numeric',
        hour: 'numeric',
        minute: 'numeric',
        second: 'numeric',
      });
    }
  }

  /** Offset in ms such that local = utc + offset. */
  offset(utcMs: number): number {
    if (this.fixedOffset !== null) return this.fixedOffset;
    const key = Math.floor(utcMs / QUARTER_HOUR);
    const hit = this.cache.get(key);
    if (hit !== undefined) return hit;
    const probe = key * QUARTER_HOUR;
    const off = this.computeOffset(probe);
    if (this.cache.size > 200_000) this.cache.clear();
    this.cache.set(key, off);
    return off;
  }

  /** Convert UTC ms to "local wall-clock ms" (read back with getUTC* getters). */
  toLocal(utcMs: number): number {
    return utcMs + this.offset(utcMs);
  }

  /** Convert local wall-clock ms back to UTC ms (DST gaps resolve forward). */
  fromLocal(localMs: number): number {
    const guess = localMs - this.offset(localMs);
    const off2 = this.offset(guess);
    return localMs - off2;
  }

  private computeOffset(utcMs: number): number {
    const parts = (this.fmt as Intl.DateTimeFormat).formatToParts(new Date(utcMs));
    let y = 0;
    let mo = 0;
    let d = 0;
    let h = 0;
    let mi = 0;
    let s = 0;
    for (const p of parts) {
      switch (p.type) {
        case 'year':
          y = +p.value;
          break;
        case 'month':
          mo = +p.value;
          break;
        case 'day':
          d = +p.value;
          break;
        case 'hour':
          h = +p.value;
          break;
        case 'minute':
          mi = +p.value;
          break;
        case 'second':
          s = +p.value;
          break;
        default:
          break;
      }
    }
    const asUtc = Date.UTC(y, mo - 1, d, h, mi, s);
    return asUtc - Math.floor(utcMs / 1000) * 1000;
  }
}

export function isValidTimeZone(tz: string): boolean {
  if (tz === 'UTC' || tz === 'local') return true;
  try {
    new Intl.DateTimeFormat('en-US', { timeZone: tz });
    return true;
  } catch {
    return false;
  }
}

/** A curated list of common zones for pickers. */
export const COMMON_TIME_ZONES: readonly string[] = [
  'UTC',
  'America/New_York',
  'America/Chicago',
  'America/Denver',
  'America/Los_Angeles',
  'America/Toronto',
  'America/Sao_Paulo',
  'Europe/London',
  'Europe/Berlin',
  'Europe/Paris',
  'Europe/Zurich',
  'Europe/Moscow',
  'Africa/Johannesburg',
  'Asia/Dubai',
  'Asia/Kolkata',
  'Asia/Kathmandu',
  'Asia/Singapore',
  'Asia/Hong_Kong',
  'Asia/Shanghai',
  'Asia/Tokyo',
  'Australia/Sydney',
  'Pacific/Auckland',
];
