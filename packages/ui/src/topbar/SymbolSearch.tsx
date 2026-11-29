import type { DataAdapter, ExchangeInfo, SymbolSearchResult, SymbolType } from '@nova-charts/data';
import { useEffect, useId, useMemo, useRef, useState } from 'react';
import { IconHistory, IconSearch } from '../icons';
import { cn, Highlight, Modal } from '../primitives';
import { activeChart, useTerminal, useTerminalApi } from '../state/store';

const TABS: ReadonlyArray<{ id: SymbolType | 'all'; label: string }> = [
  { id: 'all', label: 'All' },
  { id: 'stock', label: 'Stocks' },
  { id: 'fund', label: 'Funds' },
  { id: 'futures', label: 'Futures' },
  { id: 'forex', label: 'Forex' },
  { id: 'crypto', label: 'Crypto' },
  { id: 'index', label: 'Indices' },
  { id: 'bond', label: 'Bonds' },
  { id: 'economy', label: 'Economy' },
];

const TYPE_LABEL: Record<SymbolType, string> = {
  stock: 'stock',
  fund: 'fund',
  futures: 'futures',
  forex: 'forex',
  crypto: 'crypto',
  index: 'index',
  bond: 'bond',
  economy: 'economy',
};

/** Small country badge (text, so it renders the same on every OS). */
export function CountryBadge({ code }: { code?: string }): JSX.Element | null {
  if (!code) return null;
  return (
    <span className="inline-flex h-4 min-w-[22px] items-center justify-center rounded-[3px] bg-hover px-1 font-mono text-[9.5px] font-semibold text-muted" title={code === 'GL' ? 'Global' : code}>
      {code === 'GL' ? '◍' : code}
    </span>
  );
}

export function SymbolSearchDialog({ adapter }: { adapter: DataAdapter }): JSX.Element {
  const api = useTerminalApi();
  const search = useTerminal((s) => s.search);
  const recent = useTerminal((s) => s.prefs.recentSymbols);
  const active = useTerminal(activeChart);
  const [query, setQuery] = useState('');
  const [tab, setTab] = useState<SymbolType | 'all'>('all');
  const [exchange, setExchange] = useState('');
  const [exchanges, setExchanges] = useState<ExchangeInfo[]>([]);
  const [results, setResults] = useState<SymbolSearchResult[]>([]);
  /** Query + filters the current results belong to (Enter must not act on stale rows). */
  const [resultsKey, setResultsKey] = useState('');
  const [recentRows, setRecentRows] = useState<SymbolSearchResult[]>([]);
  const [sel, setSel] = useState(0);
  const listRef = useRef<HTMLDivElement | null>(null);
  const listId = useId();

  useEffect(() => {
    if (search.open) {
      // Every open starts unfiltered, so type-to-search always finds the symbol.
      setQuery(search.initial);
      setTab('all');
      setExchange('');
      setSel(0);
    }
  }, [search.open, search.initial]);

  useEffect(() => {
    void adapter.getExchanges?.().then(setExchanges);
  }, [adapter]);

  // Debounced instant search.
  useEffect(() => {
    if (!search.open) return;
    const key = `${query}|${tab}|${exchange}`;
    const t = setTimeout(() => {
      void runSearch().then((r) => {
        setResults(r);
        setResultsKey(key);
        setSel(0);
      });
    }, 90);
    return () => clearTimeout(t);
    // runSearch is derived from these inputs.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [adapter, query, tab, exchange, search.open]);

  // Recent symbols shown when the query is empty.
  useEffect(() => {
    if (!search.open || recent.length === 0) {
      setRecentRows([]);
      return;
    }
    void Promise.all(
      recent.map(async (sym) => {
        try {
          const i = await adapter.resolveSymbol(sym);
          return { symbol: i.symbol, ticker: i.ticker, name: i.name, exchange: i.exchange, type: i.type, ...(i.country ? { country: i.country } : {}) } as SymbolSearchResult;
        } catch {
          return null;
        }
      }),
    ).then((rows) => setRecentRows(rows.filter((r): r is SymbolSearchResult => r !== null)));
  }, [adapter, recent, search.open]);

  const rows = useMemo(() => {
    if (query.trim()) return results;
    const recentSet = new Set(recentRows.map((r) => r.symbol));
    return [...recentRows.filter((r) => tab === 'all' || r.type === tab), ...results.filter((r) => !recentSet.has(r.symbol))];
  }, [query, results, recentRows, tab]);
  const recentCount = query.trim() ? 0 : recentRows.filter((r) => tab === 'all' || r.type === tab).length;

  function runSearch(): Promise<SymbolSearchResult[]> {
    return adapter.searchSymbols(query, { ...(tab !== 'all' ? { type: tab } : {}), ...(exchange ? { exchange } : {}), limit: 60 });
  }

  const choose = (r: SymbolSearchResult): void => {
    const s = api.getState();
    if (search.mode === 'compare') {
      if (r.symbol !== active.symbol && !active.compare.includes(r.symbol)) {
        s.updateChart({ compare: [...active.compare, r.symbol], ...(active.scaleMode === 'normal' ? { scaleMode: 'percent' } : {}) });
      }
    } else {
      s.updateChart({ symbol: r.symbol, compare: [] });
    }
    s.pushRecentSymbol(r.symbol);
    s.closeSearch();
  };

  const onKey = (e: React.KeyboardEvent): void => {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setSel((v) => Math.min(rows.length - 1, v + 1));
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setSel((v) => Math.max(0, v - 1));
    } else if (e.key === 'Enter') {
      e.preventDefault();
      if (query.trim() && resultsKey !== `${query}|${tab}|${exchange}`) {
        // Typed faster than the debounce: search now and take the best match.
        void runSearch().then((r) => r[0] && choose(r[0]));
        return;
      }
      const r = rows[sel];
      if (r) choose(r);
    }
  };

  useEffect(() => {
    listRef.current?.querySelector(`[data-index="${sel}"]`)?.scrollIntoView({ block: 'nearest' });
  }, [sel]);

  return (
    <Modal
      open={search.open}
      onOpenChange={(o) => (o ? undefined : api.getState().closeSearch())}
      title={search.mode === 'compare' ? 'Compare or add symbol' : 'Symbol search'}
      wide
    >
      <div className="flex flex-col gap-2 border-b border-line p-3">
        <div className="relative">
          <IconSearch className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted" />
          <input
            autoFocus
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            onKeyDown={onKey}
            placeholder="Search symbol or name"
            className="nv-input h-10 pl-10 text-[17px]"
            role="combobox"
            aria-expanded="true"
            aria-controls={listId}
            aria-activedescendant={rows[sel] ? `${listId}-${sel}` : undefined}
            aria-label="Search symbols"
            data-testid="symbol-search-input"
          />
        </div>
        <div className="flex flex-wrap items-center gap-1" role="tablist" aria-label="Instrument type">
          {TABS.map((t) => (
            <button
              key={t.id}
              type="button"
              role="tab"
              aria-selected={tab === t.id}
              onClick={() => setTab(t.id)}
              className={cn('h-9 rounded-full px-3 text-[14px]', tab === t.id ? 'bg-accent text-accent-fg' : 'text-muted hover:bg-hover hover:text-fg')}
            >
              {t.label}
            </button>
          ))}
          <select
            value={exchange}
            onChange={(e) => setExchange(e.target.value)}
            className="ml-auto h-9 rounded-sm border border-line bg-bg px-2 text-[14px] text-fg"
            aria-label="Exchange"
          >
            <option value="">All exchanges</option>
            {exchanges.map((x) => (
              <option key={x.code} value={x.code}>
                {x.code} · {x.name}
              </option>
            ))}
          </select>
        </div>
      </div>
      <div ref={listRef} id={listId} role="listbox" aria-label="Results" className="min-h-[240px] flex-1 overflow-y-auto p-1">
        {rows.length === 0 && <div className="p-8 text-center text-muted">No symbols match “{query}”.</div>}
        {rows.map((r, i) => (
          <div key={`${r.symbol}-${i < recentCount ? 'r' : 'x'}`}>
            {i === 0 && recentCount > 0 && <div className="nv-label">Recent</div>}
            {i === recentCount && recentCount > 0 && <div className="nv-label">All results</div>}
            <div
              id={`${listId}-${i}`}
              data-index={i}
              role="option"
              aria-selected={i === sel}
              onMouseEnter={() => setSel(i)}
              onClick={() => choose(r)}
              className={cn('flex h-10 cursor-pointer items-center gap-3 rounded-sm px-3', i === sel && 'bg-hover')}
            >
              <span className="w-4 text-muted">{i < recentCount ? <IconHistory size={18} /> : null}</span>
              <span className="w-28 shrink-0 font-semibold">
                <Highlight text={r.ticker} query={query} />
              </span>
              <span className="min-w-0 flex-1 truncate text-muted">
                <Highlight text={r.name} query={query} />
              </span>
              <span className="w-16 text-right text-[13px] text-muted">{TYPE_LABEL[r.type]}</span>
              <span className="flex w-24 items-center justify-end gap-1.5 text-[14px]">
                {r.exchange}
                <CountryBadge {...(r.country ? { code: r.country } : {})} />
              </span>
            </div>
          </div>
        ))}
      </div>
      <div className="flex gap-4 border-t border-line px-4 py-2 text-[13px] text-muted">
        <span>↑ ↓ to navigate</span>
        <span>Enter to select</span>
        <span>Esc to close</span>
      </div>
    </Modal>
  );
}
