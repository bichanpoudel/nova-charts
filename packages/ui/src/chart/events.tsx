import type { Chart } from '@nova-charts/core';
import type { DataAdapter, SymbolInfo, TimeEvent, TimeEventKind } from '@nova-charts/data';
import * as Tooltip from '@radix-ui/react-tooltip';
import { useEffect, useMemo, useState } from 'react';
import { cn } from '../primitives';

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

const cache = new Map<string, Promise<TimeEvent[]>>();
const YEAR = 365 * 86_400_000;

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

function EventCard({ events }: { events: TimeEvent[] }): JSX.Element {
  return (
    <div className="flex max-w-[340px] flex-col gap-2.5">
      <div className="text-[13px] text-muted">
        {formatEventDate(events[0]!.time)}
        {events.length > 1 ? ` · ${events.length} events` : ''}
      </div>
      {events.slice(0, 5).map((e, i) => {
        const st = EVENT_STYLE[e.kind] ?? EVENT_STYLE.custom;
        const url = safeEventUrl(e.url);
        return (
          <div key={i} className="flex flex-col gap-1">
            <div className="flex items-start gap-2">
              <span className="mt-0.5 shrink-0 rounded-[4px] px-1.5 text-[12px] font-semibold leading-5" style={{ background: st.color, color: 'var(--nv-accent-text)' }}>
                {st.label}
              </span>
              <span className="font-medium leading-6">{e.title}</span>
            </div>
            {(e.description || e.source) && (
              <div className="text-[13px] text-muted">
                {e.description}
                {e.description && e.source ? ' · ' : ''}
                {e.source}
              </div>
            )}
            {url && (
              <a className="pointer-events-auto text-[13px] text-accent hover:underline" href={url} target="_blank" rel="noopener noreferrer">
                Read more
              </a>
            )}
          </div>
        );
      })}
      {events.length > 5 && <div className="text-[13px] text-muted">+{events.length - 5} more in the Events panel</div>}
    </div>
  );
}

/** Markers along the bottom of the main pane; events closer than a marker's width are grouped. */
export function EventMarkers({ chart, events }: { chart: Chart | null; events: TimeEvent[] }): JSX.Element | null {
  const [tick, setTick] = useState(0);
  useEffect(() => {
    if (!chart) return;
    let raf = 0;
    const bump = (): void => {
      cancelAnimationFrame(raf);
      raf = requestAnimationFrame(() => setTick((n) => n + 1));
    };
    const offs = [chart.on('visibleRangeChange', bump), chart.on('resize', bump), chart.on('layout', bump), chart.on('dataChange', bump)];
    bump();
    return () => {
      cancelAnimationFrame(raf);
      offs.forEach((o) => o());
    };
  }, [chart]);
  const groups = useMemo(() => {
    if (!chart || events.length === 0) return [];
    const rect = chart.paneRect(0);
    const main = chart.mainSeries();
    if (!rect || !main || main.store.length === 0) return [];
    const x0 = rect.x;
    const x1 = rect.x + rect.width;
    const out: Array<{ x: number; items: TimeEvent[] }> = [];
    for (const e of events) {
      const x = chart.timeToX(e.time);
      // The bottom-left corner holds the logo and the toolbar tab: markers start after it.
      if (!Number.isFinite(x) || x < x0 + 52 || x > x1 - 8) continue;
      const last = out[out.length - 1];
      if (last && x - last.x < 22) last.items.push(e);
      else out.push({ x, items: [e] });
    }
    return out.map((g) => ({ ...g, y: rect.y + rect.height - 28 }));
    // `tick` re-runs this when the view moves.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [chart, events, tick]);
  if (groups.length === 0) return null;
  return (
    <div className="pointer-events-none absolute inset-0 z-[1]" data-testid="event-markers">
      {groups.map((g) => {
        const kinds = [...new Set(g.items.map((e) => e.kind))];
        const st = EVENT_STYLE[kinds.length === 1 ? kinds[0]! : 'custom'] ?? EVENT_STYLE.custom;
        return (
          <Tooltip.Root key={`${g.items[0]!.time}-${g.items.length}`} delayDuration={80}>
            <Tooltip.Trigger asChild>
              <button
                type="button"
                className="pointer-events-auto absolute inline-flex h-[22px] min-w-[22px] -translate-x-1/2 items-center justify-center rounded-full border-[1.5px] bg-bg px-1 text-[11px] font-bold leading-none shadow-sm transition-transform hover:scale-110"
                style={{ left: g.x, top: g.y, borderColor: st.color, color: st.color }}
                aria-label={`${g.items.length > 1 ? `${g.items.length} events` : st.label} on ${formatEventDate(g.items[0]!.time)}: ${g.items.map((e) => e.title).join('; ')}`}
                data-testid="event-marker"
                data-kind={kinds.join(',')}
              >
                {g.items.length > 1 ? g.items.length : st.letter}
              </button>
            </Tooltip.Trigger>
            <Tooltip.Portal>
              <Tooltip.Content side="top" sideOffset={8} collisionPadding={8} className={cn('nv-menu z-[70] p-3 text-[14px]')} data-testid="event-card">
                <EventCard events={g.items} />
              </Tooltip.Content>
            </Tooltip.Portal>
          </Tooltip.Root>
        );
      })}
    </div>
  );
}
