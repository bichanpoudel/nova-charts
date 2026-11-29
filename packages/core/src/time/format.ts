import { TickWeight } from './time-weights';

/** Locale strings used by the canvas engine. Swap for i18n. */
export interface ChartLocale {
  monthsShort: readonly string[];
  weekdaysShort: readonly string[];
}

export const EN_LOCALE: ChartLocale = {
  monthsShort: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  weekdaysShort: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
};

const d = new Date(0);
const pad2 = (n: number): string => (n < 10 ? `0${n}` : `${n}`);

/** Label for a time-axis tick. `local` is wall-clock ms (read with UTC getters). */
export function formatTickLabel(local: number, weight: number, locale: ChartLocale = EN_LOCALE): string {
  d.setTime(local);
  if (weight >= TickWeight.Year) return `${d.getUTCFullYear()}`;
  if (weight >= TickWeight.Month) return locale.monthsShort[d.getUTCMonth()] as string;
  if (weight >= TickWeight.Day) return `${d.getUTCDate()}`;
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  if (weight >= TickWeight.Minute1) return hm;
  return `${hm}:${pad2(d.getUTCSeconds())}`;
}

/** Full label for the crosshair time box. */
export function formatCrosshairTime(local: number, intervalMs: number, locale: ChartLocale = EN_LOCALE): string {
  d.setTime(local);
  const date = `${locale.weekdaysShort[d.getUTCDay()]} ${d.getUTCDate()} ${locale.monthsShort[d.getUTCMonth()]} '${pad2(
    d.getUTCFullYear() % 100,
  )}`;
  if (intervalMs >= 86_400_000) return date;
  const hm = `${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}`;
  if (intervalMs >= 60_000) return `${date}  ${hm}`;
  return `${date}  ${hm}:${pad2(d.getUTCSeconds())}`;
}

/** ISO-like date string in local wall-clock ms: YYYY-MM-DD HH:mm. */
export function formatDateTime(local: number, withTime = true): string {
  d.setTime(local);
  const ds = `${d.getUTCFullYear()}-${pad2(d.getUTCMonth() + 1)}-${pad2(d.getUTCDate())}`;
  return withTime ? `${ds} ${pad2(d.getUTCHours())}:${pad2(d.getUTCMinutes())}` : ds;
}

/** "mm:ss" or "hh:mm:ss" countdown. */
export function formatCountdown(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  if (h > 0) return `${pad2(h)}:${pad2(m)}:${pad2(s)}`;
  return `${pad2(m)}:${pad2(s)}`;
}
