import { formatPrice } from '@nova-charts/core';
import type { DataAdapter, SymbolInfo, SymbolSearchResult } from '@nova-charts/data';
import { memo, useCallback, useEffect, useRef, useState, type JSX } from 'react';
import { IconClose, IconPlus, IconSearch } from './icons';
import { Tip } from './primitives';
import { cn } from './utils';

import { activeChart, useTerminal, useTerminalApi } from './state/store';

interface Quote {
  info: SymbolInfo;
  last: number;
  prevClose: number;
}

/** Live quote for one symbol: previous daily close plus a 1-minute stream. */
function useQuote(adapter: DataAdapter, symbol: string): Quote | null {
  const [q, setQ] = useState<Quote | null>(null);
  useEffect(() => {
    let cancelled = false;
    let sub: string | null = null;
    void (async () => {
      try {
        const info = await adapter.resolveSymbol(symbol);
        const now = Date.now();
        const [{ bars: d }, { bars: m }] = await Promise.all([
          adapter.getBars(info, '1D', now - 10 * 86_400_000, now, { countBack: 2 }),
          adapter.getBars(info, '1m', now - 3 * 3_600_000, now, { countBack: 2 }),
        ]);
        if (cancelled) return;
        const last = m.length ? m.close[m.length - 1]! : d.length ? d.close[d.length - 1]! : NaN;
        const prevClose = d.length > 1 ? d.close[d.length - 2]! : d.length ? d.open[0]! : NaN;
        setQ({ info, last, prevClose });
        sub = adapter.subscribe(info, '1m', (b) => setQ((p) => (p && p.last !== b.close ? { ...p, last: b.close } : p)));
      } catch {
        /* unknown symbol: the row shows a dash */
      }
    })();
    return () => {
      cancelled = true;
      if (sub) adapter.unsubscribe(sub);
    };
  }, [adapter, symbol]);
  return q;
}

const Row = memo(function Row({ adapter, symbol, active, onPick, onRemove }: { adapter: DataAdapter; symbol: string; active: boolean; onPick: (symbol: string) => void; onRemove: (symbol: string) => void }): JSX.Element {
  const q = useQuote(adapter, symbol);
  const ch = q ? q.last - q.prevClose : NaN;
  const pct = q && q.prevClose ? (100 * ch) / q.prevClose : NaN;
  const up = ch >= 0;
  const prec = q?.info.pricePrecision ?? 2;
  return (
    <li className={cn('group relative flex cursor-pointer items-center gap-2 px-3 py-2 hover:bg-hover', active && 'bg-accent/10')} onClick={() => onPick(symbol)} data-testid="watch-row" data-symbol={symbol}>
      <span className={cn('absolute inset-y-1 left-0 w-0.5 rounded-full', active ? 'bg-accent' : 'bg-transparent')} />
      <div className="min-w-0 flex-1">
        <div className="truncate text-[15px] font-semibold">{symbol.split(':').pop()}</div>
        <div className="truncate text-[13px] text-muted">{q?.info.name ?? symbol.split(':')[0]}</div>
      </div>
      <div className="text-right tabular-nums">
        <div className="text-[15px]">{Number.isFinite(q?.last ?? NaN) ? formatPrice(q!.last, prec) : '—'}</div>
        <div className={cn('text-[13px]', !Number.isFinite(ch) ? 'text-muted' : up ? 'text-up' : 'text-down')}>
          {Number.isFinite(pct) ? `${up ? '+' : ''}${pct.toFixed(2)}%` : '—'}
        </div>
      </div>
      <Tip label="Remove from watchlist">
        <button
          type="button"
          className="absolute right-1 top-1 hidden h-7 w-7 items-center justify-center rounded-sm bg-raised text-muted hover:text-down group-hover:inline-flex"
          onClick={(e) => {
            e.stopPropagation();
            onRemove(symbol);
          }}
          aria-label={`Remove ${symbol} from watchlist`}
        >
          <IconClose size={16} />
        </button>
      </Tip>
    </li>
  );
});

/** Watchlist panel (hosted by the right sidebar). */
export function Watchlist({ adapter }: { adapter: DataAdapter }): JSX.Element | null {
  const api = useTerminalApi();
  const open = true;
  const list = useTerminal((s) => s.prefs.watchlist);
  const current = useTerminal((s) => activeChart(s).symbol);
  const [adding, setAdding] = useState(false);
  const [q, setQ] = useState('');
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
  const seeded = useRef(false);

  // First open with an empty list: seed it with a few symbols from the data source.
  useEffect(() => {
    if (!open || list.length || seeded.current) return;
    seeded.current = true;
    void adapter.searchSymbols('', { limit: 8 }).then((r) => {
      if (!api.getState().prefs.watchlist.length) api.getState().setPrefs({ watchlist: r.slice(0, 8).map((x) => x.symbol) });
    });
  }, [open, list.length, adapter, api]);

  useEffect(() => {
    if (!adding) return;
    let live = true;
    // A slow answer to an earlier query must not replace the current one.
    const t = setTimeout(() => void adapter.searchSymbols(q, { limit: 8 }).then((r) => live && setResults(r)), 150);
    return () => {
      live = false;
      clearTimeout(t);
    };
  }, [q, adding, adapter]);

  const pick = useCallback((symbol: string) => api.getState().updateChart({ symbol }), [api]);
  const remove = useCallback((symbol: string) => api.getState().setPrefs({ watchlist: api.getState().prefs.watchlist.filter((x) => x !== symbol) }), [api]);
  const s = api.getState();
  const add = (sym: string): void => {
    if (!list.includes(sym)) s.setPrefs({ watchlist: [...list, sym].slice(0, 200) });
    setAdding(false);
    setQ('');
  };
  return (
    <section className="flex h-full min-h-0 flex-col" aria-label="Watchlist" data-testid="watchlist">
      <header className="flex h-12 items-center gap-1 border-b border-line px-3">
        <span className="flex-1 text-[15px] font-semibold">Watchlist</span>
        <Tip label="Add symbol">
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-hover" onClick={() => setAdding(!adding)} aria-label="Add symbol" data-testid="watch-add">
            <IconPlus size={20} />
          </button>
        </Tip>
        <Tip label="Close panel" shortcut="Alt+W">
          <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md hover:bg-hover" onClick={() => s.closePanel()} aria-label="Close watchlist">
            <IconClose size={20} />
          </button>
        </Tip>
      </header>
      {adding && (
        <div className="border-b border-line p-2">
          <div className="flex items-center gap-2 rounded-md border border-line px-2">
            <IconSearch size={18} />
            <input
              autoFocus
              className="h-10 flex-1 bg-transparent outline-none"
              placeholder="Search symbols"
              value={q}
              maxLength={40}
              onChange={(e) => setQ(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && q.trim()) void adapter.searchSymbols(q.trim(), { limit: 1 }).then((r) => r[0] && add(r[0].symbol));
                if (e.key === 'Escape') setAdding(false);
              }}
              aria-label="Search symbols to add"
              data-testid="watch-search"
            />
          </div>
          <ul className="mt-1">
            {results.map((r) => (
              <li key={r.symbol}>
                <button type="button" className="flex w-full items-center justify-between rounded-sm px-2 py-1.5 text-left hover:bg-hover" onClick={() => add(r.symbol)}>
                  <span className="font-medium">{r.ticker}</span>
                  <span className="truncate pl-2 text-[13px] text-muted">{r.name}</span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
      <div className="flex items-center justify-between px-3 py-1.5 text-[13px] text-muted">
        <span>Symbol</span>
        <span>Last, change</span>
      </div>
      <ul className="min-h-0 flex-1 overflow-y-auto" role="list">
        {list.map((sym) => (
          <Row key={sym} adapter={adapter} symbol={sym} active={sym === current} onPick={pick} onRemove={remove} />
        ))}
        {list.length === 0 && <li className="px-3 py-8 text-center text-muted">Add symbols with +</li>}
      </ul>
    </section>
  );
}
