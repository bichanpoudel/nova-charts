import { parseInterval, TimeZoneResolver, type Bar, type BarColumns } from '@nova-charts/core';
import { gaussian, hashString, mulberry32 } from './prng';
import { alignTime, generateRandomWalk, inSession } from './random-walk';
import type {
  DataAdapter,
  GetBarsOptions,
  GetBarsResult,
  SymbolInfo,
  SymbolSearchFilters,
  SymbolSearchResult,
} from './types';

const ALL_INTERVALS = ['1s', '5s', '15s', '1m', '3m', '5m', '15m', '30m', '1h', '2h', '4h', '1D', '1W', '1M'];

interface MockSymbolDef {
  info: SymbolInfo;
  startPrice: number;
  annualVolatility: number;
  baseVolume: number;
}

const US_SESSION = { kind: 'weekly', days: [1, 2, 3, 4, 5], open: 9 * 60 + 30, close: 16 * 60, timeZone: 'America/New_York' } as const;
const FX_SESSION = { kind: 'weekly', days: [1, 2, 3, 4, 5], open: 0, close: 24 * 60, timeZone: 'UTC' } as const;

function def(
  symbol: string,
  name: string,
  type: SymbolInfo['type'],
  startPrice: number,
  annualVolatility: number,
  minMove: number,
  extra: Partial<SymbolInfo> = {},
  baseVolume = 1000,
): MockSymbolDef {
  const [exchange, ticker] = symbol.split(':') as [string, string];
  const pricePrecision = Math.max(0, Math.round(-Math.log10(minMove)));
  return {
    info: {
      symbol,
      ticker,
      name,
      description: name,
      exchange,
      type,
      currency: 'USD',
      timezone: 'UTC',
      session: { kind: '24x7' },
      pricePrecision,
      minMove,
      supportedIntervals: ALL_INTERVALS,
      hasVolume: true,
      ...extra,
    },
    startPrice,
    annualVolatility,
    baseVolume,
  };
}

/** Fictional instruments: names and exchanges are invented for the demo. */
export const MOCK_SYMBOLS: readonly MockSymbolDef[] = [
  def('NOVX:BTCUSD', 'Bitcoin / US Dollar (simulated)', 'crypto', 42000, 0.65, 0.01, {}, 350),
  def('NOVX:ETHUSD', 'Ether / US Dollar (simulated)', 'crypto', 2300, 0.75, 0.01, {}, 2200),
  def('NOVX:SOLUSD', 'Solana / US Dollar (simulated)', 'crypto', 95, 0.95, 0.001, {}, 18000),
  def('NYSX:ACME', 'Acme Robotics Inc. (simulated)', 'stock', 148, 0.32, 0.01, { session: US_SESSION, timezone: 'America/New_York' }, 90000),
  def('NYSX:GLOBX', 'Globex Energy Corp. (simulated)', 'stock', 62, 0.38, 0.01, { session: US_SESSION, timezone: 'America/New_York' }, 140000),
  def('NYSX:INITECH', 'Initech Software (simulated)', 'stock', 310, 0.28, 0.01, { session: US_SESSION, timezone: 'America/New_York' }, 60000),
  def('FXSIM:EURUSD', 'Euro / US Dollar (simulated)', 'forex', 1.085, 0.07, 0.00001, { session: FX_SESSION }, 5000),
  def('FXSIM:USDJPY', 'US Dollar / Yen (simulated)', 'forex', 148.2, 0.09, 0.001, { session: FX_SESSION, currency: 'JPY' }, 5000),
  def('IDXS:NV100', 'Nova 100 Index (simulated)', 'index', 17850, 0.2, 0.01, { session: US_SESSION, timezone: 'America/New_York' }, 0),
  def('FUTS:GOLD1!', 'Gold Futures (simulated)', 'futures', 2035, 0.15, 0.1, {}, 1200),
];

export interface MockAdapterOptions {
  /** Live tick period in ms. */
  tickMs?: number;
  /** Fix "now" for reproducible output (tests). */
  now?: () => number;
}

interface Subscription {
  timer: ReturnType<typeof setInterval>;
}

/** Offline, deterministic data source. The default adapter. */
export class MockAdapter implements DataAdapter {
  readonly id = 'mock';
  readonly name = 'Simulated data';
  private readonly tickMs: number;
  private readonly now: () => number;
  private readonly subs = new Map<string, Subscription>();
  private readonly lastBars = new Map<string, Bar>();
  private seq = 0;

  constructor(options: MockAdapterOptions = {}) {
    this.tickMs = options.tickMs ?? 500;
    this.now = options.now ?? (() => Date.now());
  }

  async searchSymbols(query: string, filters: SymbolSearchFilters = {}): Promise<SymbolSearchResult[]> {
    const q = query.trim().toLowerCase();
    const out = MOCK_SYMBOLS.map((d) => d.info).filter((s) => {
      if (filters.exchange && s.exchange !== filters.exchange) return false;
      if (filters.type && s.type !== filters.type) return false;
      if (!q) return true;
      return s.symbol.toLowerCase().includes(q) || s.name.toLowerCase().includes(q);
    });
    // Ticker-prefix matches first.
    out.sort((a, b) => Number(!a.ticker.toLowerCase().startsWith(q)) - Number(!b.ticker.toLowerCase().startsWith(q)));
    return out.slice(0, filters.limit ?? 50).map(({ symbol, ticker, name, exchange, type }) => ({ symbol, ticker, name, exchange, type }));
  }

  async resolveSymbol(symbol: string): Promise<SymbolInfo> {
    const d = this.find(symbol);
    return d.info;
  }

  private find(symbol: string): MockSymbolDef {
    const up = symbol.toUpperCase();
    const d = MOCK_SYMBOLS.find((s) => s.info.symbol === up || s.info.ticker === up);
    if (!d) throw new Error(`Unknown symbol ${symbol}`);
    return d;
  }

  async getBars(symbol: SymbolInfo, interval: string, from: number, to: number, options: GetBarsOptions = {}): Promise<GetBarsResult> {
    return { bars: this.getBarsSync(symbol, interval, from, to, options), noData: false };
  }

  /** Synchronous variant (handy for benchmarks and tests). */
  getBarsSync(symbol: SymbolInfo, interval: string, from: number, to: number, options: GetBarsOptions = {}): BarColumns {
    const d = this.find(symbol.symbol);
    const end = Math.min(to, this.now());
    const ms = parseInterval(interval).ms;
    const count = options.countBack ?? Math.max(1, Math.min(500_000, Math.ceil((end - from) / ms)));
    const cols = generateRandomWalk({
      seed: hashString(`${d.info.symbol}|${interval}`),
      count,
      interval,
      endTime: end,
      startPrice: d.startPrice,
      annualVolatility: d.annualVolatility,
      minMove: d.info.minMove,
      session: d.info.session,
      baseVolume: d.baseVolume || 1000,
    });
    const n = cols.length;
    if (n > 0) {
      this.lastBars.set(`${d.info.symbol}|${interval}`, {
        time: cols.time[n - 1]!,
        open: cols.open[n - 1]!,
        high: cols.high[n - 1]!,
        low: cols.low[n - 1]!,
        close: cols.close[n - 1]!,
        volume: cols.volume[n - 1]!,
      });
    }
    if (options.countBack === undefined && n > 0 && cols.time[0]! < from) {
      // Trim to the requested window.
      let k = 0;
      while (k < n && cols.time[k]! < from) k++;
      return sliceColumns(cols, k, n);
    }
    return cols;
  }

  subscribe(symbol: SymbolInfo, interval: string, onBar: (bar: Bar) => void): string {
    const id = `mock-${++this.seq}`;
    const d = this.find(symbol.symbol);
    const key = `${d.info.symbol}|${interval}`;
    const rand = mulberry32(hashString(`${key}|live|${this.now()}`));
    const g = gaussian(rand);
    const ms = parseInterval(interval).ms;
    const sigma = d.annualVolatility * Math.sqrt(this.tickMs / (365.25 * 86_400_000)) * 6;
    const mm = d.info.minMove;
    const round = (v: number): number => Math.round(v / mm) * mm;
    const tz = d.info.session.kind === 'weekly' ? new TimeZoneResolver(d.info.session.timeZone) : null;
    const timer = setInterval(() => {
      const last = this.lastBars.get(key);
      if (!last) return;
      const now = this.now();
      const barTime = alignTime(now, interval);
      // Outside the session: markets are closed, no ticks.
      if (!inSession(barTime, interval, d.info.session, tz)) return;
      const price = round(last.close * Math.exp(sigma * g()));
      const volume = Math.round((d.baseVolume || 1000) * (this.tickMs / ms) * Math.exp(0.5 * g()));
      let bar: Bar;
      if (barTime > last.time) {
        bar = { time: barTime, open: last.close, high: Math.max(last.close, price), low: Math.min(last.close, price), close: price, volume };
      } else {
        bar = {
          time: last.time,
          open: last.open,
          high: Math.max(last.high, price),
          low: Math.min(last.low, price),
          close: price,
          volume: (last.volume ?? 0) + volume,
        };
      }
      this.lastBars.set(key, bar);
      onBar(bar);
    }, this.tickMs);
    this.subs.set(id, { timer });
    return id;
  }

  unsubscribe(subscriptionId: string): void {
    const s = this.subs.get(subscriptionId);
    if (s) clearInterval(s.timer);
    this.subs.delete(subscriptionId);
  }

  destroy(): void {
    for (const id of [...this.subs.keys()]) this.unsubscribe(id);
  }
}

export function sliceColumns(c: BarColumns, from: number, to: number): BarColumns {
  return {
    time: c.time.slice(from, to),
    open: c.open.slice(from, to),
    high: c.high.slice(from, to),
    low: c.low.slice(from, to),
    close: c.close.slice(from, to),
    volume: c.volume.slice(from, to),
    length: Math.max(0, to - from),
  };
}
