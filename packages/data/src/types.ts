import type { Bar, BarColumns } from '@nova-charts/core';

export type SymbolType = 'crypto' | 'stock' | 'forex' | 'index' | 'futures' | 'fund' | 'bond' | 'economy';

/** Trading session. Times are minutes from local midnight in `timeZone`. */
export type SessionSpec =
  | { kind: '24x7' }
  | {
      kind: 'weekly';
      /** 0 = Sunday ... 6 = Saturday */
      days: readonly number[];
      open: number;
      close: number;
      timeZone: string;
      /** Exchange-local dates (YYYY-MM-DD) with no trading. */
      holidays?: readonly string[];
    };

/** Pre- and post-market windows, minutes from local midnight in the session time zone. */
export interface ExtendedSession {
  pre?: readonly [number, number];
  post?: readonly [number, number];
}

export interface SymbolInfo {
  /** Unique id, conventionally `EXCHANGE:TICKER`. */
  symbol: string;
  ticker: string;
  name: string;
  description: string;
  exchange: string;
  type: SymbolType;
  currency: string;
  /** Exchange time zone (IANA). */
  timezone: string;
  session: SessionSpec;
  /** Extended-hours windows (equities). */
  extendedSession?: ExtendedSession;
  /** ISO 3166 country code of the listing (for flags/badges). */
  country?: string;
  pricePrecision: number;
  minMove: number;
  supportedIntervals: readonly string[];
  hasVolume: boolean;
}

export interface SymbolSearchResult {
  symbol: string;
  ticker: string;
  name: string;
  exchange: string;
  type: SymbolType;
  country?: string;
}

export interface ExchangeInfo {
  code: string;
  name: string;
  country: string;
  timezone: string;
}

export interface SymbolSearchFilters {
  exchange?: string;
  type?: SymbolType;
  limit?: number;
}

export interface GetBarsOptions {
  /** Return exactly this many bars ending at `to`, ignoring `from`, when supported. */
  countBack?: number;
  /** Include pre/post-market bars when the symbol has an extended session. */
  extendedHours?: boolean;
  /** True on the first request for a symbol/interval pair. */
  firstRequest?: boolean;
}

export interface SubscribeOptions {
  /** Stream pre/post-market updates too. */
  extendedHours?: boolean;
}

export interface GetBarsResult {
  /** Columnar bars, sorted ascending by time. */
  bars: BarColumns;
  /** True when there is no data before `from`. */
  noData: boolean;
}

export interface Mark {
  time: number;
  label: string;
  text?: string;
  color?: string;
}

/** Kinds of corporate and market events shown along the bottom of a chart. */
export type TimeEventKind = 'earnings' | 'dividend' | 'split' | 'rights' | 'bonus' | 'meeting' | 'news' | 'custom';

/** A dated event for a symbol (earnings, dividend, news headline…), from `DataAdapter.getEvents`. */
export interface TimeEvent {
  time: number;
  kind: TimeEventKind;
  title: string;
  description?: string;
  /** Where it came from (shown small, e.g. "Reuters", "Exchange filing"). */
  source?: string;
  /** Optional link for "Read more" (https only; others are ignored). */
  url?: string;
}

/**
 * The contract between the chart and any market data source.
 * All market data is supplied by the integrator's chosen provider.
 */
export interface DataAdapter {
  readonly id: string;
  readonly name: string;
  searchSymbols(query: string, filters?: SymbolSearchFilters): Promise<SymbolSearchResult[]>;
  resolveSymbol(symbol: string): Promise<SymbolInfo>;
  /** Bars with `from <= time <= to` (UTC ms). */
  getBars(symbol: SymbolInfo, interval: string, from: number, to: number, options?: GetBarsOptions): Promise<GetBarsResult>;
  /** Stream live updates. `onBar` receives either an update of the last bar or a new bar. Returns a subscription id. */
  subscribe(symbol: SymbolInfo, interval: string, onBar: (bar: Bar) => void, options?: SubscribeOptions): string;
  unsubscribe(subscriptionId: string): void;
  /** Exchanges for search filters. */
  getExchanges?(): Promise<ExchangeInfo[]>;
  getMarks?(symbol: SymbolInfo, from: number, to: number): Promise<Mark[]>;
  getEvents?(symbol: SymbolInfo, from: number, to: number): Promise<TimeEvent[]>;
  /** Release sockets and timers. */
  destroy?(): void;
}

/** Convert an array of bars to columns. */
export function barsToColumns(bars: readonly Bar[]): BarColumns {
  const n = bars.length;
  const cols: BarColumns = {
    time: new Float64Array(n),
    open: new Float64Array(n),
    high: new Float64Array(n),
    low: new Float64Array(n),
    close: new Float64Array(n),
    volume: new Float64Array(n),
    length: n,
  };
  for (let i = 0; i < n; i++) {
    const b = bars[i] as Bar;
    cols.time[i] = b.time;
    cols.open[i] = b.open;
    cols.high[i] = b.high;
    cols.low[i] = b.low;
    cols.close[i] = b.close;
    cols.volume[i] = b.volume ?? NaN;
  }
  return cols;
}

export function emptyColumns(): BarColumns {
  return barsToColumns([]);
}
