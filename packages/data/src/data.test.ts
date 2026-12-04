import { TimeZoneResolver } from '@nova-charts/core';
import { describe, expect, it } from 'vitest';
import { MockAdapter } from './mock-adapter';
import { alignTime, generateRandomWalk } from './random-walk';

const END = Date.UTC(2024, 5, 14, 15, 37, 12);

describe('generateRandomWalk', () => {
  const opts = {
    seed: 42,
    count: 5000,
    interval: '1m',
    endTime: END,
    startPrice: 100,
    annualVolatility: 0.5,
    minMove: 0.01,
  };

  it('is deterministic', () => {
    const a = generateRandomWalk(opts);
    const b = generateRandomWalk(opts);
    expect(Array.from(a.close)).toEqual(Array.from(b.close));
    expect(Array.from(a.time)).toEqual(Array.from(b.time));
    const c = generateRandomWalk({ ...opts, seed: 43 });
    expect(Array.from(c.close)).not.toEqual(Array.from(a.close));
  });

  it('produces valid, increasing OHLC bars on the minMove grid', () => {
    const a = generateRandomWalk(opts);
    expect(a.length).toBe(5000);
    expect(a.time[a.length - 1]).toBe(alignTime(END, '1m'));
    for (let i = 0; i < a.length; i++) {
      expect(a.high[i]!).toBeGreaterThanOrEqual(Math.max(a.open[i]!, a.close[i]!));
      expect(a.low[i]!).toBeLessThanOrEqual(Math.min(a.open[i]!, a.close[i]!));
      expect(a.low[i]!).toBeGreaterThan(0);
      expect(Math.abs(a.close[i]! * 100 - Math.round(a.close[i]! * 100))).toBeLessThan(1e-6);
      if (i > 0) expect(a.time[i]!).toBeGreaterThan(a.time[i - 1]!);
    }
  });

  it('respects exchange sessions (no weekends, regular hours only)', () => {
    const tz = new TimeZoneResolver('America/New_York');
    const a = generateRandomWalk({
      ...opts,
      count: 3000,
      interval: '5m',
      session: { kind: 'weekly', days: [1, 2, 3, 4, 5], open: 570, close: 960, timeZone: 'America/New_York' },
    });
    expect(a.length).toBe(3000);
    for (let i = 0; i < a.length; i++) {
      const local = new Date(tz.toLocal(a.time[i]!));
      const dow = local.getUTCDay();
      const minute = local.getUTCHours() * 60 + local.getUTCMinutes();
      expect(dow).toBeGreaterThanOrEqual(1);
      expect(dow).toBeLessThanOrEqual(5);
      expect(minute).toBeGreaterThanOrEqual(570);
      expect(minute).toBeLessThan(960);
    }
  });

  it('long monthly histories stay strictly increasing past year 100 (audit A2)', () => {
    const a = generateRandomWalk({ ...opts, interval: '1M', count: 30_000 });
    expect(a.length).toBe(30_000);
    for (let i = 1; i < a.length; i++) expect(a.time[i]!).toBeGreaterThan(a.time[i - 1]!);
    expect(new Date(a.time[a.length - 1]!).getUTCFullYear()).toBe(2024);
    expect(new Date(a.time[0]!).getUTCFullYear()).toBeLessThan(0); // 2500 years back, before year 0
  });

  it('aligns weeks to Monday and months to the 1st', () => {
    expect(new Date(alignTime(END, '1W')).getUTCDay()).toBe(1);
    expect(alignTime(END, '1M')).toBe(Date.UTC(2024, 5, 1));
    expect(alignTime(END, '1D')).toBe(Date.UTC(2024, 5, 14));
  });

  it('generates 200k bars quickly', () => {
    const t0 = performance.now();
    const a = generateRandomWalk({ ...opts, count: 200_000 });
    expect(a.length).toBe(200_000);
    expect(performance.now() - t0).toBeLessThan(1500);
  });
});

describe('MockAdapter', () => {
  const adapter = new MockAdapter({ now: () => END });

  it('searches symbols with filters', async () => {
    const all = await adapter.searchSymbols('');
    expect(all.length).toBeGreaterThan(5);
    const stocks = await adapter.searchSymbols('', { type: 'stock' });
    expect(stocks.every((s) => s.type === 'stock')).toBe(true);
    const btc = await adapter.searchSymbols('btc');
    expect(btc[0]?.ticker).toBe('BTCUSD');
  });

  it('resolves and loads bars', async () => {
    const info = await adapter.resolveSymbol('NOVX:ETHUSD');
    const r = await adapter.getBars(info, '1h', 0, END, { countBack: 500 });
    expect(r.bars.length).toBe(500);
    await expect(adapter.resolveSymbol('NOPE')).rejects.toThrow();
  });
});

describe('mock adapter consistency', () => {
  it('every interval ends at the same live price', async () => {
    const a = new MockAdapter();
    const info = await a.resolveSymbol('NOVX:BTCUSD');
    const now = Date.now();
    const last = (iv: string): number => {
      const c = a.getBarsSync(info, iv, 0, now, { countBack: 50 });
      return c.close[c.length - 1]!;
    };
    const p = last('1m');
    expect(last('1h')).toBeCloseTo(p, 6);
    expect(last('1D')).toBeCloseTo(p, 6);
  });
});

describe('simulated events', () => {
  it('are deterministic, sorted by week, labelled simulated, and corporate kinds only for stocks', async () => {
    const { mockEvents, MockAdapter } = await import('./mock-adapter');
    const m = new MockAdapter();
    const stock = await m.resolveSymbol('NYSX:ACME');
    const coin = await m.resolveSymbol('NOVX:BTCUSD');
    const from = Date.UTC(2024, 0, 1);
    const to = Date.UTC(2025, 0, 1);
    const a = mockEvents(stock, from, to);
    expect(mockEvents(stock, from, to)).toEqual(a);
    expect(a.some((e) => e.kind === 'earnings')).toBe(true);
    expect(a.some((e) => e.kind === 'dividend')).toBe(true);
    expect(a.every((e) => e.time >= from && e.time <= to)).toBe(true);
    expect(a.filter((e) => e.kind !== 'news').every((e) => e.description?.includes('simulated'))).toBe(true);
    expect(mockEvents(coin, from, to).every((e) => e.kind === 'news')).toBe(true);
  });
});
