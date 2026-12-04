import type { DataAdapter, SymbolInfo, TimeEvent, TimeEventKind } from '@nova-charts/data';
import { useEffect, useState } from 'react';

/** Letter and theme colour per event kind (colours are theme tokens, never literals). */
export const EVENT_STYLE: Record<TimeEventKind, { letter: string; label: string; color: string }> = {
  earnings: { letter: 'E', label: 'Earnings', color: 'var(--nv-danger)' },
  dividend: { letter: 'D', label: 'Dividend', color: 'var(--nv-success)' },
  split: { letter: 'S', label: 'Split', color: 'var(--nv-warning)' },
  bonus: { letter: 'B', label: 'Bonus', color: 'var(--nv-warning)' },
  rights: { letter: 'R', label: 'Rights', color: 'var(--nv-accent)' },
  meeting: { letter: 'M', label: 'Meeting', color: 'var(--nv-warning)' },
  news: { letter: 'N', label: 'News', color: 'var(--nv-accent)' },
  custom: { letter: '•', label: 'Event', color: 'var(--nv-text-muted)' },
};

export const cache = new Map<string, Promise<TimeEvent[]>>();

export const YEAR = 365 * 86_400_000;

/** Only https links are rendered. */
export const safeEventUrl = (u: string | undefined): string | null => (u && /^https:\/\/[^\s"'<>]+$/i.test(u) ? u : null);

/** Events for a symbol from the adapter (10 years back to 4 months ahead), fetched once per symbol. */
export function useSymbolEvents(adapter: DataAdapter, info: SymbolInfo | null): TimeEvent[] {
  const [events, setEvents] = useState<TimeEvent[]>([]);
  useEffect(() => {
    setEvents([]);
    if (!info || !adapter.getEvents) return;
    const key = `${adapter.id}|${info.symbol}`;
    let p = cache.get(key);
    if (!p) {
      const now = Date.now();
      p = adapter.getEvents(info, now - 10 * YEAR, now + YEAR / 3).then(
        (list) => [...list].filter((e) => Number.isFinite(e.time) && typeof e.title === 'string').sort((a, b) => a.time - b.time),
        () => [],
      );
      cache.set(key, p);
    }
    let live = true;
    void p.then((list) => live && setEvents(list));
    return () => {
      live = false;
    };
  }, [adapter, info]);
  return events;
}

export const formatEventDate = (t: number): string => new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
