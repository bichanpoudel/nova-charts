import { describe, expect, it } from 'vitest';
import { formatCountdown, formatCrosshairTime, formatTickLabel } from './format';
import { intervalToMs, parseInterval } from './interval';
import { computeWeights, TickWeight, weightBetween } from './time-weights';
import { TimeZoneResolver, isValidTimeZone } from './timezone';
import { detectPrecision, formatCompact, formatPercent, formatPrice } from '../util/number-format';

const H = 3_600_000;

describe('TimeZoneResolver', () => {
  it('UTC has zero offset', () => {
    expect(new TimeZoneResolver('UTC').offset(Date.now())).toBe(0);
  });

  it('handles US DST transitions exactly', () => {
    const ny = new TimeZoneResolver('America/New_York');
    // 2024-03-10 02:00 EST -> 03:00 EDT happens at 07:00 UTC.
    expect(ny.offset(Date.UTC(2024, 2, 10, 6, 59))).toBe(-5 * H);
    expect(ny.offset(Date.UTC(2024, 2, 10, 7, 0))).toBe(-4 * H);
    // 2024-11-03 02:00 EDT -> 01:00 EST at 06:00 UTC.
    expect(ny.offset(Date.UTC(2024, 10, 3, 5, 59))).toBe(-4 * H);
    expect(ny.offset(Date.UTC(2024, 10, 3, 6, 0))).toBe(-5 * H);
  });

  it('handles non-hour offsets', () => {
    expect(new TimeZoneResolver('Asia/Kathmandu').offset(Date.UTC(2024, 5, 1))).toBe(5.75 * H);
    expect(new TimeZoneResolver('Asia/Kolkata').offset(Date.UTC(2024, 5, 1))).toBe(5.5 * H);
  });

  it('converts local back to UTC', () => {
    const ny = new TimeZoneResolver('America/New_York');
    const utc = Date.UTC(2024, 6, 4, 13, 30);
    expect(ny.fromLocal(ny.toLocal(utc))).toBe(utc);
  });

  it('validates zones', () => {
    expect(isValidTimeZone('Europe/Berlin')).toBe(true);
    expect(isValidTimeZone('Mars/Olympus')).toBe(false);
  });
});

describe('intervals', () => {
  it('parses interval strings', () => {
    expect(parseInterval('5m')).toMatchObject({ count: 5, unit: 'm', ms: 300_000, isDaily: false });
    expect(parseInterval('1D').isDaily).toBe(true);
    expect(intervalToMs('4h')).toBe(4 * H);
    expect(intervalToMs('m')).toBe(60_000);
    expect(() => parseInterval('5x')).toThrow();
  });
});

describe('tick weights', () => {
  it('assigns the most significant crossed boundary', () => {
    expect(weightBetween(Date.UTC(2023, 11, 31, 23, 59), Date.UTC(2024, 0, 1))).toBe(TickWeight.Year);
    expect(weightBetween(Date.UTC(2024, 0, 31), Date.UTC(2024, 1, 1))).toBe(TickWeight.Month);
    expect(weightBetween(Date.UTC(2024, 0, 2, 23), Date.UTC(2024, 0, 3, 1))).toBe(TickWeight.Day);
    expect(weightBetween(Date.UTC(2024, 0, 2, 11, 59), Date.UTC(2024, 0, 2, 12))).toBe(TickWeight.Hour12);
    expect(weightBetween(Date.UTC(2024, 0, 2, 13, 59), Date.UTC(2024, 0, 2, 14))).toBe(TickWeight.Hour1);
    expect(weightBetween(Date.UTC(2024, 0, 2, 13, 14), Date.UTC(2024, 0, 2, 13, 15))).toBe(TickWeight.Minute15);
    expect(weightBetween(Date.UTC(2024, 0, 2, 13, 14), Date.UTC(2024, 0, 2, 13, 14, 30))).toBe(TickWeight.Second30);
  });

  it('uses the display time zone', () => {
    // 05:00 UTC is midnight in New York (EST): a day boundary there but not in UTC.
    const t = new Float64Array([Date.UTC(2024, 0, 2, 4, 59), Date.UTC(2024, 0, 2, 5, 0)]);
    const w = new Uint8Array(2);
    computeWeights(t, 2, new TimeZoneResolver('America/New_York'), w);
    expect(w[1]).toBe(TickWeight.Day);
    computeWeights(t, 2, new TimeZoneResolver('UTC'), w);
    expect(w[1]).toBeLessThan(TickWeight.Day);
  });
});

describe('formatting', () => {
  it('formats tick labels per weight', () => {
    const t = Date.UTC(2024, 2, 12, 9, 5, 7);
    expect(formatTickLabel(t, TickWeight.Year)).toBe('2024');
    expect(formatTickLabel(t, TickWeight.Month)).toBe('Mar');
    expect(formatTickLabel(t, TickWeight.Day)).toBe('12');
    expect(formatTickLabel(t, TickWeight.Hour1)).toBe('09:05');
    expect(formatTickLabel(t, TickWeight.Second5)).toBe('09:05:07');
  });
  it('formats crosshair times by interval', () => {
    const t = Date.UTC(2024, 2, 12, 9, 5);
    expect(formatCrosshairTime(t, 86_400_000)).toBe("Tue 12 Mar '24");
    expect(formatCrosshairTime(t, 60_000)).toBe("Tue 12 Mar '24  09:05");
  });
  it('formats countdowns', () => {
    expect(formatCountdown(65_000)).toBe('01:05');
    expect(formatCountdown(3_725_000)).toBe('01:02:05');
  });
  it('formats numbers', () => {
    expect(formatPrice(1234.5, 2)).toBe('1234.50');
    expect(formatPrice(1234567.891, 2)).toBe('1234567.89');
    expect(formatCompact(1_234_567)).toBe('1.23M');
    expect(formatCompact(950)).toBe('950');
    expect(formatPercent(1.234)).toBe('+1.23%');
    expect(detectPrecision(new Float64Array([1.1, 2.25, 3.125]), 3)).toBe(3);
    expect(detectPrecision(new Float64Array([100, 200]), 2)).toBe(0);
  });
});
