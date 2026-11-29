import { TimeZoneResolver } from '@nova-charts/core';
import { describe, expect, it } from 'vitest';
import { extendedHoursPredicate, marketStatus } from './market-status';
import { MOCK_SYMBOLS, MockAdapter } from './mock-adapter';

const info = (sym: string) => MOCK_SYMBOLS.find((d) => d.info.symbol === sym)!.info;

describe('marketStatus', () => {
  const acme = info('NYSX:ACME');
  it('pre-market, open, post-market and closed on a US trading day (EST)', () => {
    // Mon 30 Nov 2026: EST = UTC-5.
    const pre = marketStatus(acme, Date.UTC(2026, 10, 30, 14, 0)); // 09:00 ET
    expect(pre.status).toBe('pre');
    expect(pre.nextStatus).toBe('open');
    expect(pre.nextChange).toBe(Date.UTC(2026, 10, 30, 14, 30));
    const open = marketStatus(acme, Date.UTC(2026, 10, 30, 15, 0));
    expect(open.status).toBe('open');
    expect(open.nextChange).toBe(Date.UTC(2026, 10, 30, 21, 0));
    expect(open.nextStatus).toBe('post');
    expect(marketStatus(acme, Date.UTC(2026, 10, 30, 22, 0)).status).toBe('post');
    const night = marketStatus(acme, Date.UTC(2026, 11, 1, 3, 0)); // 22:00 ET
    expect(night.status).toBe('closed');
    expect(night.nextChange).toBe(Date.UTC(2026, 11, 1, 9, 0)); // 04:00 ET pre-market
  });

  it('is DST-correct (EDT in summer)', () => {
    // Mon 15 Jun 2026: EDT = UTC-4, open at 13:30 UTC.
    expect(marketStatus(acme, Date.UTC(2026, 5, 15, 13, 29)).status).toBe('pre');
    expect(marketStatus(acme, Date.UTC(2026, 5, 15, 13, 30)).status).toBe('open');
  });

  it('reports holidays and skips them for the next change', () => {
    const s = marketStatus(acme, Date.UTC(2026, 10, 26, 16, 0)); // Thanksgiving
    expect(s.status).toBe('holiday');
    expect(s.nextChange).toBe(Date.UTC(2026, 10, 27, 9, 0)); // Fri 04:00 ET pre
  });

  it('weekend is closed until Monday pre-market', () => {
    const s = marketStatus(acme, Date.UTC(2026, 10, 28, 12, 0)); // Saturday
    expect(s.status).toBe('closed');
    expect(s.nextChange).toBe(Date.UTC(2026, 10, 30, 9, 0));
  });

  it('handles a Sunday–Thursday exchange with a +05:45 zone', () => {
    const k = info('KTSX:KTSXI');
    expect(marketStatus(k, Date.UTC(2026, 10, 29, 6, 0)).status).toBe('open'); // Sun 11:45 NPT
    expect(marketStatus(k, Date.UTC(2026, 11, 4, 6, 0)).status).toBe('closed'); // Fri
    expect(marketStatus(k, Date.UTC(2026, 10, 29, 6, 0)).schedule).toContain('Sun–Thu 11:00–15:00');
  });

  it('crypto is 24/7', () => {
    const s = marketStatus(info('NOVX:BTCUSD'));
    expect(s.status).toBe('24x7');
    expect(s.nextChange).toBeNull();
  });
});

describe('extended hours and tick bars', () => {
  const END = Date.UTC(2026, 10, 30, 23, 0);
  const adapter = new MockAdapter({ now: () => END });
  const ny = new TimeZoneResolver('America/New_York');

  it('includes pre/post bars only when asked, and flags them', () => {
    const acme = info('NYSX:ACME');
    const minuteOf = (t: number) => {
      const l = ny.toLocal(t);
      return Math.floor((l % 86_400_000) / 60_000);
    };
    const reg = adapter.getBarsSync(acme, '5m', 0, END, { countBack: 400 });
    for (let i = 0; i < reg.length; i++) {
      const m = minuteOf(reg.time[i]!);
      expect(m >= 570 && m < 960).toBe(true);
    }
    const ext = adapter.getBarsSync(acme, '5m', 0, END, { countBack: 400, extendedHours: true });
    const pred = extendedHoursPredicate(acme)!;
    let flagged = 0;
    for (let i = 0; i < ext.length; i++) {
      const m = minuteOf(ext.time[i]!);
      expect(m >= 240 && m < 1200).toBe(true);
      if (pred(ext.time[i]!)) flagged++;
    }
    expect(flagged).toBeGreaterThan(50);
  });

  it('tick bars have irregular, strictly increasing times', () => {
    const b = adapter.getBarsSync(info('NOVX:BTCUSD'), '100T', 0, END, { countBack: 300 });
    const gaps = new Set<number>();
    for (let i = 1; i < b.length; i++) {
      expect(b.time[i]!).toBeGreaterThan(b.time[i - 1]!);
      gaps.add(b.time[i]! - b.time[i - 1]!);
    }
    expect(gaps.size).toBeGreaterThan(50);
  });

  it('ranks exact ticker matches first and covers every instrument type', async () => {
    const r = await adapter.searchSymbols('eurusd');
    expect(r[0]?.symbol).toBe('FXSIM:EURUSD');
    const types = new Set(MOCK_SYMBOLS.map((d) => d.info.type));
    for (const t of ['stock', 'fund', 'futures', 'forex', 'crypto', 'index', 'bond', 'economy']) expect(types.has(t as never)).toBe(true);
    expect(MOCK_SYMBOLS.length).toBeGreaterThan(100);
    const kt = await adapter.searchSymbols('', { exchange: 'KTSX' });
    expect(kt.every((s) => s.exchange === 'KTSX')).toBe(true);
  });
});
