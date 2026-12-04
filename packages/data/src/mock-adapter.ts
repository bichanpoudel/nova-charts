import { parseInterval, TimeZoneResolver, type Bar, type BarColumns } from '@nova-charts/core';
import { gaussian, hashString, mulberry32 } from './prng';
import { alignTime, generateRandomWalk, inSession } from './random-walk';
import type {
  DataAdapter,
  ExchangeInfo,
  ExtendedSession,
  GetBarsOptions,
  GetBarsResult,
  SessionSpec,
  SymbolInfo,
  SymbolSearchFilters,
  SymbolSearchResult,
  SymbolType,
  SubscribeOptions,
  TimeEvent,
} from './types';

export const ALL_INTERVALS: readonly string[] = [
  '1T', '10T', '100T', '1000T',
  '1s', '5s', '10s', '15s', '30s', '45s',
  '1m', '2m', '3m', '5m', '10m', '15m', '30m', '45m',
  '1h', '2h', '3h', '4h', '6h', '12h',
  '1D', '1W', '1M', '3M', '6M', '12M',
];

interface MockSymbolDef {
  info: SymbolInfo;
  startPrice: number;
  annualVolatility: number;
  baseVolume: number;
}

/** Fictional exchanges. Names and codes are invented for the demo. */
export const MOCK_EXCHANGES: readonly ExchangeInfo[] = [
  { code: 'NYSX', name: 'New York Simulated Exchange', country: 'US', timezone: 'America/New_York' },
  { code: 'NQSX', name: 'Nova Quoted Securities (sim)', country: 'US', timezone: 'America/New_York' },
  { code: 'LDSX', name: 'London Simulated Exchange', country: 'GB', timezone: 'Europe/London' },
  { code: 'TKSX', name: 'Tokyo Simulated Exchange', country: 'JP', timezone: 'Asia/Tokyo' },
  { code: 'KTSX', name: 'Kathmandu Simulated Exchange', country: 'NP', timezone: 'Asia/Kathmandu' },
  { code: 'NOVX', name: 'Nova Crypto (sim)', country: 'GL', timezone: 'UTC' },
  { code: 'FXSIM', name: 'FX (sim)', country: 'GL', timezone: 'UTC' },
  { code: 'FUTS', name: 'Futures (sim)', country: 'US', timezone: 'America/Chicago' },
  { code: 'IDXS', name: 'Indices (sim)', country: 'US', timezone: 'America/New_York' },
  { code: 'BNDX', name: 'Bonds (sim)', country: 'US', timezone: 'America/New_York' },
  { code: 'ECON', name: 'Economic data (sim)', country: 'GL', timezone: 'UTC' },
];

/** US exchange holidays 2025–2027 (exchange-local dates). */
const US_HOLIDAYS = [
  '2025-01-01', '2025-01-20', '2025-02-17', '2025-04-18', '2025-05-26', '2025-06-19', '2025-07-04', '2025-09-01', '2025-11-27', '2025-12-25',
  '2026-01-01', '2026-01-19', '2026-02-16', '2026-04-03', '2026-05-25', '2026-06-19', '2026-07-03', '2026-09-07', '2026-11-26', '2026-12-25',
  '2027-01-01', '2027-01-18', '2027-02-15', '2027-03-26', '2027-05-31', '2027-06-18', '2027-07-05', '2027-09-06', '2027-11-25', '2027-12-24',
];

const WEEKDAYS = [1, 2, 3, 4, 5];
const US_SESSION: SessionSpec = { kind: 'weekly', days: WEEKDAYS, open: 570, close: 960, timeZone: 'America/New_York', holidays: US_HOLIDAYS };
const US_EXT: ExtendedSession = { pre: [240, 570], post: [960, 1200] };
const SESSIONS: Record<string, { session: SessionSpec; ext?: ExtendedSession }> = {
  NYSX: { session: US_SESSION, ext: US_EXT },
  NQSX: { session: US_SESSION, ext: US_EXT },
  IDXS: { session: US_SESSION },
  BNDX: { session: { kind: 'weekly', days: WEEKDAYS, open: 480, close: 1020, timeZone: 'America/New_York', holidays: US_HOLIDAYS } },
  LDSX: { session: { kind: 'weekly', days: WEEKDAYS, open: 480, close: 990, timeZone: 'Europe/London' } },
  TKSX: { session: { kind: 'weekly', days: WEEKDAYS, open: 540, close: 900, timeZone: 'Asia/Tokyo' } },
  // Sunday-Thursday exchange: shows that sessions are fully data-driven (a regional adapter supplies its own).
  KTSX: { session: { kind: 'weekly', days: [0, 1, 2, 3, 4], open: 660, close: 900, timeZone: 'Asia/Kathmandu' } },
  FXSIM: { session: { kind: 'weekly', days: WEEKDAYS, open: 0, close: 1440, timeZone: 'UTC' } },
  FUTS: { session: { kind: 'weekly', days: WEEKDAYS, open: 0, close: 1440, timeZone: 'America/Chicago' } },
  NOVX: { session: { kind: '24x7' } },
  ECON: { session: { kind: '24x7' } },
};

const CURRENCY: Record<string, string> = { LDSX: 'GBP', TKSX: 'JPY', KTSX: 'NPR' };

function def(
  symbol: string,
  name: string,
  type: SymbolType,
  startPrice: number,
  annualVolatility: number,
  minMove: number,
  baseVolume = 1000,
  extra: Partial<SymbolInfo> = {},
): MockSymbolDef {
  const [exchange, ticker] = symbol.split(':') as [string, string];
  const ex = MOCK_EXCHANGES.find((e) => e.code === exchange);
  const sess = SESSIONS[exchange] ?? { session: { kind: '24x7' } as SessionSpec };
  const pricePrecision = Math.max(0, Math.round(-Math.log10(minMove)));
  return {
    info: {
      symbol,
      ticker,
      name,
      description: name,
      exchange,
      type,
      currency: CURRENCY[exchange] ?? 'USD',
      timezone: ex?.timezone ?? 'UTC',
      session: sess.session,
      ...(sess.ext ? { extendedSession: sess.ext } : {}),
      ...(ex ? { country: ex.country } : {}),
      pricePrecision,
      minMove,
      supportedIntervals: ALL_INTERVALS,
      hasVolume: type !== 'index' && type !== 'economy',
      ...extra,
    },
    startPrice,
    annualVolatility,
    baseVolume,
  };
}

// Deterministic fictional company names.
const PREFIX = ['Acme', 'Globex', 'Initech', 'Umbra', 'Vertex', 'Halcyon', 'Northwind', 'Aurora', 'Bluefin', 'Cobalt', 'Dynamo', 'Ember', 'Fathom', 'Granite', 'Helix', 'Ion', 'Juniper', 'Kestrel', 'Lumen', 'Meridian', 'Nimbus', 'Onyx', 'Pinnacle', 'Quasar', 'Riverstone', 'Solace', 'Tidal', 'Upland', 'Vantage', 'Willow'];
const SUFFIX = ['Robotics', 'Energy', 'Software', 'Biotech', 'Logistics', 'Foods', 'Semiconductors', 'Holdings', 'Motors', 'Materials', 'Telecom', 'Health', 'Media', 'Aerospace', 'Retail'];

function makeStocks(exchange: string, count: number, seed: number, priceBase: number, vol: number, volume: number): MockSymbolDef[] {
  const r = mulberry32(seed);
  const out: MockSymbolDef[] = [];
  const used = new Set<string>();
  for (let k = 0; out.length < count && k < count * 20; k++) {
    const p = PREFIX[Math.floor(r() * PREFIX.length)]!;
    const s = SUFFIX[Math.floor(r() * SUFFIX.length)]!;
    const len = 3 + Math.floor(r() * 2);
    const ticker = (p.slice(0, 2) + s.slice(0, len - 2)).toUpperCase();
    if (used.has(ticker)) continue;
    used.add(ticker);
    const price = Math.round(priceBase * (0.2 + r() * 3) * 100) / 100;
    out.push(def(`${exchange}:${ticker}`, `${p} ${s} (simulated)`, 'stock', price, vol * (0.7 + r() * 0.8), exchange === 'TKSX' || exchange === 'KTSX' ? 1 : 0.01, Math.round(volume * (0.3 + r() * 2))));
  }
  return out;
}

/** Fictional instruments: names, tickers and exchanges are invented for the demo. */
export const MOCK_SYMBOLS: readonly MockSymbolDef[] = [
  // Crypto (24/7)
  def('NOVX:BTCUSD', 'Bitcoin / US Dollar (simulated)', 'crypto', 42000, 0.65, 0.01, 350),
  def('NOVX:ETHUSD', 'Ether / US Dollar (simulated)', 'crypto', 2300, 0.75, 0.01, 2200),
  def('NOVX:SOLUSD', 'Solana / US Dollar (simulated)', 'crypto', 95, 0.95, 0.001, 18000),
  def('NOVX:XRPUSD', 'XRP / US Dollar (simulated)', 'crypto', 0.62, 0.9, 0.0001, 900000),
  def('NOVX:ADAUSD', 'Cardano / US Dollar (simulated)', 'crypto', 0.48, 0.95, 0.0001, 700000),
  def('NOVX:DOGEUSD', 'Dogecoin / US Dollar (simulated)', 'crypto', 0.09, 1.1, 0.00001, 4000000),
  def('NOVX:LTCUSD', 'Litecoin / US Dollar (simulated)', 'crypto', 72, 0.8, 0.01, 9000),
  def('NOVX:ETHBTC', 'Ether / Bitcoin (simulated)', 'crypto', 0.055, 0.5, 0.00001, 4000),
  // Stocks
  def('NYSX:ACME', 'Acme Robotics Inc. (simulated)', 'stock', 148, 0.32, 0.01, 90000),
  def('NYSX:GLOBX', 'Globex Energy Corp. (simulated)', 'stock', 62, 0.38, 0.01, 140000),
  def('NYSX:INITECH', 'Initech Software (simulated)', 'stock', 310, 0.28, 0.01, 60000),
  ...makeStocks('NYSX', 16, 11, 80, 0.3, 80000),
  ...makeStocks('NQSX', 16, 12, 120, 0.42, 120000),
  ...makeStocks('LDSX', 10, 13, 6, 0.25, 300000),
  ...makeStocks('TKSX', 10, 14, 2500, 0.27, 50000),
  ...makeStocks('KTSX', 10, 15, 700, 0.35, 8000),
  // Funds
  def('NYSX:NVTOT', 'Nova Total Market Fund (simulated)', 'fund', 240, 0.16, 0.01, 400000),
  def('NYSX:NVDIV', 'Nova Dividend Income Fund (simulated)', 'fund', 78, 0.13, 0.01, 200000),
  def('NYSX:NVBND', 'Nova Aggregate Bond Fund (simulated)', 'fund', 72, 0.05, 0.01, 150000),
  def('NQSX:NVTEC', 'Nova Technology Leaders Fund (simulated)', 'fund', 410, 0.24, 0.01, 300000),
  def('NYSX:NVGLD', 'Nova Gold Trust (simulated)', 'fund', 185, 0.15, 0.01, 250000),
  def('LDSX:NVEUR', 'Nova Europe Equity Fund (simulated)', 'fund', 34, 0.17, 0.01, 90000),
  // Forex
  def('FXSIM:EURUSD', 'Euro / US Dollar (simulated)', 'forex', 1.085, 0.07, 0.00001, 5000),
  def('FXSIM:USDJPY', 'US Dollar / Japanese Yen (simulated)', 'forex', 148.2, 0.09, 0.001, 5000, { currency: 'JPY' }),
  def('FXSIM:GBPUSD', 'British Pound / US Dollar (simulated)', 'forex', 1.27, 0.08, 0.00001, 4000),
  def('FXSIM:AUDUSD', 'Australian Dollar / US Dollar (simulated)', 'forex', 0.66, 0.09, 0.00001, 3000),
  def('FXSIM:USDCHF', 'US Dollar / Swiss Franc (simulated)', 'forex', 0.88, 0.07, 0.00001, 3000, { currency: 'CHF' }),
  def('FXSIM:USDNPR', 'US Dollar / Nepalese Rupee (simulated)', 'forex', 133.4, 0.03, 0.01, 1000, { currency: 'NPR' }),
  def('FXSIM:EURGBP', 'Euro / British Pound (simulated)', 'forex', 0.855, 0.06, 0.00001, 2500, { currency: 'GBP' }),
  // Futures
  def('FUTS:GOLD1!', 'Gold Futures (simulated)', 'futures', 2035, 0.15, 0.1, 1200),
  def('FUTS:SILV1!', 'Silver Futures (simulated)', 'futures', 23.5, 0.25, 0.005, 900),
  def('FUTS:CRUD1!', 'Crude Oil Futures (simulated)', 'futures', 76, 0.35, 0.01, 3000),
  def('FUTS:NGAS1!', 'Natural Gas Futures (simulated)', 'futures', 2.6, 0.55, 0.001, 2500),
  def('FUTS:CORN1!', 'Corn Futures (simulated)', 'futures', 460, 0.22, 0.25, 1500),
  def('FUTS:NV1001!', 'Nova 100 Index Futures (simulated)', 'futures', 17900, 0.2, 0.25, 2000),
  // Indices
  def('IDXS:NV100', 'Nova 100 Index (simulated)', 'index', 17850, 0.2, 0.01, 0),
  def('IDXS:NV500', 'Nova 500 Index (simulated)', 'index', 5100, 0.17, 0.01, 0),
  def('IDXS:NVSMALL', 'Nova Small Cap Index (simulated)', 'index', 2050, 0.24, 0.01, 0),
  def('IDXS:NVVOL', 'Nova Volatility Index (simulated)', 'index', 14.5, 0.9, 0.01, 0),
  def('KTSX:KTSXI', 'Kathmandu Composite Index (simulated)', 'index', 2700, 0.22, 0.01, 0),
  // Bonds
  def('BNDX:US10Y', 'US 10-Year Yield (simulated)', 'bond', 4.25, 0.25, 0.001, 0),
  def('BNDX:US02Y', 'US 2-Year Yield (simulated)', 'bond', 4.6, 0.28, 0.001, 0),
  def('BNDX:US30Y', 'US 30-Year Yield (simulated)', 'bond', 4.4, 0.2, 0.001, 0),
  def('BNDX:DE10Y', 'German 10-Year Yield (simulated)', 'bond', 2.3, 0.3, 0.001, 0),
  // Economy
  def('ECON:USCPI', 'US Consumer Price Index (simulated)', 'economy', 310, 0.02, 0.1, 0),
  def('ECON:USUNR', 'US Unemployment Rate (simulated)', 'economy', 3.9, 0.15, 0.1, 0),
  def('ECON:USGDP', 'US GDP Growth (simulated)', 'economy', 2.4, 0.4, 0.1, 0),
  def('ECON:NPCPI', 'Nepal Consumer Price Index (simulated)', 'economy', 180, 0.03, 0.1, 0),
];

export interface MockAdapterOptions {
  /** Live tick period in ms. */
  tickMs?: number;
  /** Fix "now" for reproducible output (tests). */
  now?: () => number;
}

export type MockSubscribeOptions = SubscribeOptions;

/** Offline, deterministic data source. The default adapter. */
export class MockAdapter implements DataAdapter {
  readonly id = 'mock';
  readonly name = 'Simulated data';
  private readonly tickMs: number;
  private readonly now: () => number;
  private readonly subs = new Map<string, ReturnType<typeof setInterval>>();
  private readonly lastBars = new Map<string, Bar>();
  /** One live price per symbol, shared by every interval's stream. */
  private readonly live = new Map<string, { price: number; t: number }>();

  private livePrice(d: MockSymbolDef): number {
    let l = this.live.get(d.info.symbol);
    if (!l) {
      const h = (hashString(`${d.info.symbol}|anchor`) % 10_000) / 10_000;
      const mm = d.info.minMove;
      l = { price: Math.round((d.startPrice * (0.85 + 0.3 * h)) / mm) * mm, t: 0 };
      this.live.set(d.info.symbol, l);
    }
    return l.price;
  }
  private seq = 0;

  constructor(options: MockAdapterOptions = {}) {
    this.tickMs = options.tickMs ?? 500;
    this.now = options.now ?? (() => Date.now());
  }

  async getExchanges(): Promise<ExchangeInfo[]> {
    return [...MOCK_EXCHANGES];
  }

  async searchSymbols(query: string, filters: SymbolSearchFilters = {}): Promise<SymbolSearchResult[]> {
    const q = query.trim().toLowerCase();
    const scored: Array<[number, SymbolInfo]> = [];
    for (const d of MOCK_SYMBOLS) {
      const s = d.info;
      if (filters.exchange && s.exchange !== filters.exchange) continue;
      if (filters.type && s.type !== filters.type) continue;
      const t = s.ticker.toLowerCase();
      let score: number;
      if (!q) score = 1;
      else if (t === q || s.symbol.toLowerCase() === q) score = 100;
      else if (t.startsWith(q)) score = 50 - t.length;
      else if (s.symbol.toLowerCase().includes(q)) score = 20;
      else if (s.name.toLowerCase().includes(q)) score = 10;
      else continue;
      scored.push([score, s]);
    }
    scored.sort((a, b) => b[0] - a[0] || a[1].ticker.localeCompare(b[1].ticker));
    return scored.slice(0, filters.limit ?? 50).map(([, s]) => ({
      symbol: s.symbol,
      ticker: s.ticker,
      name: s.name,
      exchange: s.exchange,
      type: s.type,
      ...(s.country ? { country: s.country } : {}),
    }));
  }

  async resolveSymbol(symbol: string): Promise<SymbolInfo> {
    return this.find(symbol).info;
  }

  /**
   * Simulated corporate events and headlines, deterministic per symbol and week:
   * quarterly earnings and half-yearly dividends for stocks and funds, an occasional
   * rights issue or general meeting, and market headlines for everything. Clearly
   * labelled as simulated; real adapters return their provider's calendar and news.
   */
  async getEvents(symbol: SymbolInfo, from: number, to: number): Promise<TimeEvent[]> {
    return mockEvents(symbol, from, Math.min(to, this.now() + 120 * 86_400_000));
  }

  private find(symbol: string): MockSymbolDef {
    const up = symbol.toUpperCase();
    const d = MOCK_SYMBOLS.find((s) => s.info.symbol === up || s.info.ticker === up);
    if (!d) throw new Error(`Unknown symbol ${symbol}`);
    return d;
  }

  /** Session used for generation: widened to pre/post when extended hours are requested. */
  private sessionFor(d: MockSymbolDef, extended: boolean): SessionSpec {
    const s = d.info.session;
    const ext = d.info.extendedSession;
    if (!extended || !ext || s.kind !== 'weekly') return s;
    return { ...s, open: ext.pre?.[0] ?? s.open, close: ext.post?.[1] ?? s.close };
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
      session: this.sessionFor(d, options.extendedHours ?? false),
      baseVolume: d.baseVolume || 1000,
    });
    if (d.baseVolume === 0) cols.volume.fill(NaN);
    const n = cols.length;
    // Requests that reach the live edge end at the symbol's shared live price, so every interval
    // (and the watchlist) shows the same price. Scaling keeps the shape of the walk.
    if (n > 0 && end >= this.now() - ms) {
      const k = this.livePrice(d) / cols.close[n - 1]!;
      const mm = d.info.minMove;
      const r = (v: number): number => Math.round((v * k) / mm) * mm;
      for (let i = 0; i < n; i++) {
        cols.open[i] = r(cols.open[i]!);
        cols.high[i] = r(cols.high[i]!);
        cols.low[i] = r(cols.low[i]!);
        cols.close[i] = r(cols.close[i]!);
      }
    }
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
      let k = 0;
      while (k < n && cols.time[k]! < from) k++;
      return sliceColumns(cols, k, n);
    }
    return cols;
  }

  subscribe(symbol: SymbolInfo, interval: string, onBar: (bar: Bar) => void, options: MockSubscribeOptions = {}): string {
    const id = `mock-${++this.seq}`;
    const d = this.find(symbol.symbol);
    const key = `${d.info.symbol}|${interval}`;
    const g = gaussian(mulberry32(hashString(`${key}|live|${this.now()}`)));
    const pi = parseInterval(interval);
    const sigma = d.annualVolatility * Math.sqrt(this.tickMs / (365.25 * 86_400_000)) * 6;
    const mm = d.info.minMove;
    const round = (v: number): number => Math.round(v / mm) * mm;
    const session = this.sessionFor(d, options.extendedHours ?? false);
    const tz = session.kind === 'weekly' ? new TimeZoneResolver(session.timeZone) : null;
    let ticksInBar = 0;
    const timer = setInterval(() => {
      const last = this.lastBars.get(key);
      if (!last) return;
      const now = this.now();
      const barTime = pi.isTick ? now : alignTime(now, interval);
      if (!inSession(pi.isTick ? now : barTime, pi.isTick ? '1s' : interval, session, tz)) return;
      // Advance the symbol's shared price at most once per tick period; every stream reads it.
      this.livePrice(d);
      const shared = this.live.get(d.info.symbol)!;
      if (now - shared.t >= this.tickMs * 0.9) {
        shared.price = round(shared.price * Math.exp(sigma * g()));
        shared.t = now;
      }
      const price = shared.price;
      const volume = d.baseVolume === 0 ? NaN : Math.round((d.baseVolume || 1000) * (this.tickMs / Math.max(1000, pi.ms)) * Math.exp(0.5 * g()) + 1);
      // Tick bars complete after `count` trades; time bars when the clock enters the next period.
      const newBar = pi.isTick ? ++ticksInBar > pi.count : barTime > last.time;
      let bar: Bar;
      if (newBar) {
        ticksInBar = 1;
        bar = { time: Math.max(barTime, last.time + 1), open: last.close, high: Math.max(last.close, price), low: Math.min(last.close, price), close: price, volume };
      } else {
        bar = { time: last.time, open: last.open, high: Math.max(last.high, price), low: Math.min(last.low, price), close: price, volume: (last.volume ?? 0) + volume };
      }
      this.lastBars.set(key, bar);
      onBar(bar);
    }, this.tickMs);
    this.subs.set(id, timer);
    return id;
  }

  unsubscribe(subscriptionId: string): void {
    const t = this.subs.get(subscriptionId);
    if (t) clearInterval(t);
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

const WEEK = 7 * 86_400_000;
const HEADLINES = [
  'Volume spikes as traders reposition ahead of the close',
  'Analysts revise targets after sector update',
  'Price tests a key support level',
  'Breakout above resistance draws momentum buyers',
  'Funding rates turn neutral after rally',
  'Large block trade reported',
  'Session ends near day high',
  'Volatility cools after central bank remarks',
];

/** Deterministic simulated events between `from` and `to` (UTC ms). Exported for tests. */
export function mockEvents(symbol: SymbolInfo, from: number, to: number): TimeEvent[] {
  const out: TimeEvent[] = [];
  const corporate = symbol.type === 'stock' || symbol.type === 'fund';
  const tag = ' (simulated)';
  // Week-aligned so the same week always produces the same events.
  for (let w = Math.floor(from / WEEK); w * WEEK <= to; w++) {
    const h = hashString(`${symbol.symbol}|ev|${w}`);
    const t = w * WEEK + ((h % 5) + 1) * 86_400_000 + 14 * 3_600_000;
    if (t < from || t > to) continue;
    if (corporate && w % 13 === 0) {
      const q = Math.floor(((w * WEEK) / (91 * 86_400_000)) % 4) + 1;
      const eps = ((h % 900) / 100 + 0.4).toFixed(2);
      out.push({ time: t, kind: 'earnings', title: `Q${q} earnings: EPS ${eps}`, description: `Reported EPS ${eps}${tag}.`, source: 'Company filing' });
    } else if (corporate && w % 26 === 7) {
      const pct = (h % 25) + 5;
      out.push({ time: t, kind: 'dividend', title: `Dividend ${pct}% · cash ${(pct / 2).toFixed(1)}%, bonus ${(pct / 2).toFixed(1)}%`, description: `Book closure in 2 weeks${tag}.`, source: 'Exchange notice' });
    } else if (corporate && w % 52 === 33) {
      out.push({ time: t, kind: 'rights', title: 'Rights issue 1:5', description: `Rights share announced${tag}.`, source: 'Exchange notice' });
    } else if (corporate && w % 52 === 40) {
      out.push({ time: t, kind: 'meeting', title: 'Annual general meeting', description: `AGM scheduled${tag}.`, source: 'Company filing' });
    } else if (h % 4 === 0) {
      out.push({ time: t, kind: 'news', title: HEADLINES[h % HEADLINES.length]!, description: `Simulated headline for ${symbol.ticker}.`, source: 'Simulated wire' });
    }
  }
  return out;
}
