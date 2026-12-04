# Connecting market data

The chart contains no market data. The terminal reads everything through one interface, `DataAdapter`, from `@nova-charts/data`. Implement it once per provider and pass it to `<Terminal adapter={...}>`.

## The contract

```ts
interface DataAdapter {
  readonly id: string;
  readonly name: string;
  searchSymbols(query: string, filters?: { exchange?: string; type?: SymbolType; limit?: number }): Promise<SymbolSearchResult[]>;
  resolveSymbol(symbol: string): Promise<SymbolInfo>;
  getBars(symbol: SymbolInfo, interval: string, from: number, to: number, options?: GetBarsOptions): Promise<GetBarsResult>;
  subscribe(symbol: SymbolInfo, interval: string, onBar: (bar: Bar) => void, options?: SubscribeOptions): string;
  unsubscribe(subscriptionId: string): void;
  getExchanges?(): Promise<ExchangeInfo[]>;           // optional: search filters
  getMarks?(symbol, from, to): Promise<Mark[]>;       // optional
  getEvents?(symbol, from, to): Promise<TimeEvent[]>; // optional: earnings, dividends, news
  destroy?(): void;                                    // close sockets and timers
}
```

The full types, with comments, are in `packages/data/src/types.ts`.

Rules the terminal relies on:

- **Times are UTC milliseconds.** `getBars` covers `from <= time <= to`, inclusive.
- **`getBars` returns columns sorted ascending**: `{ bars: BarColumns, noData }`. Build the columns with `barsToColumns(bars)` if you have an array of objects. Set `noData: true` when nothing exists before `from`; that stops further history requests as the user scrolls back.
- `options.countBack`, when present, asks for exactly that many bars ending at `to`. Honour it if your API can; otherwise return the range.
- **`subscribe` calls `onBar` with the bar in progress.** A bar with the same `time` as the last one replaces it; a later `time` starts a new bar. Return any unique string id.
- **Intervals** are a count plus a unit: `T` ticks, `s` seconds, `m` minutes, `h` hours, `D` days, `W` weeks, `M` months. Examples: `1T`, `5s`, `1m`, `15m`, `4h`, `1D`, `1W`, `1M`. A unit is required. `parseInterval()` and `intervalToMs()` from `@nova-charts/core` convert them. List the intervals your feed supports in `SymbolInfo.supportedIntervals`.
- `SymbolInfo.session` drives gap-free time axes and the market-status badge: `{ kind: '24x7' }` for crypto, or `{ kind: 'weekly', days: [1, 2, 3, 4, 5], open: 570, close: 960, timeZone: 'America/New_York', holidays: ['2026-12-25'] }` (minutes from local midnight).

## Example: REST history plus a WebSocket stream

A template for a typical exchange API. Replace the URLs and field mapping with your provider's.

```ts
import { barsToColumns, type DataAdapter, type GetBarsResult, type SymbolInfo, type SymbolSearchResult } from '@nova-charts/data';
import { intervalToMs, type Bar } from '@nova-charts/core';

const REST = 'https://api.example.com';
const WS = 'wss://stream.example.com';

export class ExampleAdapter implements DataAdapter {
  readonly id = 'example';
  readonly name = 'Example Exchange';
  private sockets = new Map<string, WebSocket>();
  private seq = 0;

  async searchSymbols(query: string): Promise<SymbolSearchResult[]> {
    const list: Array<{ symbol: string; name: string }> = await (await fetch(`${REST}/symbols?q=${encodeURIComponent(query)}`)).json();
    return list.map((s) => ({ symbol: `EXMPL:${s.symbol}`, ticker: s.symbol, name: s.name, exchange: 'EXMPL', type: 'crypto' }));
  }

  async resolveSymbol(symbol: string): Promise<SymbolInfo> {
    const ticker = symbol.split(':').pop()!;
    return {
      symbol, ticker, name: ticker, description: ticker, exchange: 'EXMPL', type: 'crypto', currency: 'USD',
      timezone: 'Etc/UTC', session: { kind: '24x7' }, pricePrecision: 2, minMove: 0.01, hasVolume: true,
      supportedIntervals: ['1m', '5m', '15m', '1h', '4h', '1D', '1W'],
    };
  }

  async getBars(info: SymbolInfo, interval: string, from: number, to: number): Promise<GetBarsResult> {
    // Map our interval names ('1m', '4h', '1D') to the provider's if they differ.
    const url = `${REST}/klines?symbol=${info.ticker}&interval=${interval}&start=${from}&end=${to}`;
    const rows: Array<[number, string, string, string, string, string]> = await (await fetch(url)).json();
    const bars: Bar[] = rows.map(([t, o, h, l, c, v]) => ({ time: t, open: +o, high: +h, low: +l, close: +c, volume: +v }));
    return { bars: barsToColumns(bars), noData: bars.length === 0 };
  }

  subscribe(info: SymbolInfo, interval: string, onBar: (bar: Bar) => void): string {
    const id = `sub${this.seq++}`;
    const ws = new WebSocket(`${WS}/kline/${info.ticker}/${interval}`);
    const step = intervalToMs(interval);
    ws.onmessage = (ev) => {
      const k = JSON.parse(ev.data);
      onBar({ time: Math.floor(k.t / step) * step, open: +k.o, high: +k.h, low: +k.l, close: +k.c, volume: +k.v });
    };
    this.sockets.set(id, ws);
    return id;
  }

  unsubscribe(id: string): void {
    this.sockets.get(id)?.close();
    this.sockets.delete(id);
  }

  destroy(): void {
    for (const ws of this.sockets.values()) ws.close();
    this.sockets.clear();
  }
}
```

Browsers block cross-origin requests unless the provider sends CORS headers. If yours does not, or it needs a secret key, put a small proxy on your server and point `REST`/`WS` at it. Never ship API secrets to the browser.

## Example: static data (CSV, JSON, a backtest)

```ts
class StaticAdapter implements DataAdapter {
  readonly id = 'static';
  readonly name = 'Local data';
  constructor(private info: SymbolInfo, private bars: Bar[]) {}
  async searchSymbols() {
    const { symbol, ticker, name, exchange, type } = this.info;
    return [{ symbol, ticker, name, exchange, type }];
  }
  async resolveSymbol() { return this.info; }
  async getBars(_s: SymbolInfo, _i: string, from: number, to: number) {
    const slice = this.bars.filter((b) => b.time >= from && b.time <= to);
    return { bars: barsToColumns(slice), noData: !this.bars.some((b) => b.time < from) };
  }
  subscribe() { return 'none'; }
  unsubscribe() {}
}
```

For a chart without the terminal, skip adapters and call `series.setData(bars)` directly.

## Events and news

Implement `getEvents(symbol, from, to)` to show earnings, dividends, rights, bonus shares, splits, meetings and headlines as markers along the bottom of the chart and in the *News and events* panel. It is called once per symbol (10 years back to 4 months ahead) and cached.

```ts
async getEvents(symbol, from, to) {
  const rows = await fetch(`/api/events?s=${encodeURIComponent(symbol.ticker)}&from=${from}&to=${to}`).then((r) => r.json());
  return rows.map((r) => ({
    time: Date.parse(r.date),          // UTC ms
    kind: r.type,                      // 'earnings' | 'dividend' | 'split' | 'rights' | 'bonus' | 'meeting' | 'news' | 'custom'
    title: r.headline,                 // shown in bold
    description: r.summary,            // optional
    source: r.source,                  // optional, e.g. 'Exchange notice'
    url: r.link,                       // optional, https only
  }));
}
```

Text is rendered as plain text (never HTML) and only `https://` links are shown.

## Alerts and your adapter

The alert engine calls `getBars(symbol, '1m', …, { countBack: 2 })` and then `subscribe(symbol, '1m', …)` for every symbol that has an active alert, independently of the charts on screen. Support the `1m` interval (or map it to your feed's smallest one) for alerts to work.

## Test your adapter

`MockAdapter` in `packages/data/src/mock-adapter.ts` is a complete reference implementation (sessions, holidays, extended hours, live ticks). `packages/data/src/data.test.ts` shows how to test one with Vitest. Run `pnpm test`.
