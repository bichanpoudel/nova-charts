import { describe, expect, it } from 'vitest';
import { isSafeSymbol, isValidInterval, safeColor, safeImageSrc, sanitizeLayout } from './state/sanitize';

const good = {
  version: 1,
  id: 'l1',
  name: 'My layout',
  grid: '2h',
  active: 0,
  favorite: false,
  updatedAt: 1,
  charts: [{ id: 'c1', symbol: 'NOVX:BTCUSD', interval: '1h', style: 'candles', scaleMode: 'log', inverted: false, lockRatio: false, extendedHours: false, compare: ['NOVX:ETHUSD'], indicators: [{ id: 'i1', type: 'rsi', inputs: { length: 14 } }] }],
};

describe('sanitizeLayout', () => {
  it('keeps a valid layout', () => {
    const d = sanitizeLayout(JSON.parse(JSON.stringify(good)));
    expect(d.charts[0]).toMatchObject({ symbol: 'NOVX:BTCUSD', scaleMode: 'log', indicators: [{ type: 'rsi', inputs: { length: 14 } }] });
    expect(d.grid).toBe('2h');
  });
  it('keeps valid per-plot widths and visibility, drops bad ones', () => {
    const ind = { id: 'i1', type: 'macd', inputs: {}, widths: { macd: 2, signal: 99, hist: 'x' }, plotHidden: { signal: true, hist: 'yes' } };
    const d = sanitizeLayout({ ...good, charts: [{ ...good.charts[0], indicators: [ind] }] });
    expect(d.charts[0]!.indicators![0]).toMatchObject({ widths: { macd: 2 }, plotHidden: { signal: true } });
  });
  it('rejects non-layouts and drops invalid charts and fields', () => {
    expect(() => sanitizeLayout({})).toThrow(/not a layout/);
    expect(() => sanitizeLayout({ ...good, charts: [{ symbol: '<script>', interval: '1h' }] })).toThrow(/no valid charts/);
    const d = sanitizeLayout({
      ...good,
      grid: 'evil',
      __proto__x: 1,
      charts: [{ ...good.charts[0], style: 'nope', interval: 'bogus' }, { ...good.charts[0], style: 'nope', compare: ['ok:A', '"><img>'] }],
    });
    expect(d.charts).toHaveLength(1);
    expect(d.charts[0]!.style).toBe('candles');
    expect(d.charts[0]!.compare).toEqual(['ok:A']);
    expect(d.grid).toBe('1');
    expect(Object.keys(d)).not.toContain('__proto__x');
  });
  it('strips remote images and bad colours from drawings', () => {
    const d = sanitizeLayout({
      ...good,
      drawings: {
        'NOVX:BTCUSD': [
          { id: 'd1', type: 'image', points: [{ time: 1, price: 2 }], style: { color: 'url(javascript:alert(1))', text: 'x'.repeat(10_000) }, params: { image: 'https://tracker.example/p.gif' } },
        ],
        'bad sym<>': [],
      },
    });
    const dr = d.drawings!['NOVX:BTCUSD']![0]!;
    expect(dr.params.image).toBe('');
    expect('color' in dr.style).toBe(false);
    expect(dr.style.text.length).toBe(5000);
    expect(Object.keys(d.drawings!)).toEqual(['NOVX:BTCUSD']);
  });
});

describe('validators', () => {
  it('symbols, intervals, colours, images', () => {
    expect(isSafeSymbol('NASDAQ:AAPL')).toBe(true);
    expect(isSafeSymbol('a"><svg')).toBe(false);
    expect(isValidInterval('15m')).toBe(true);
    expect(isValidInterval('15x')).toBe(false);
    expect(safeColor('#ff0000')).toBe('#ff0000');
    expect(safeColor('rgba(1,2,3,0.5)')).toBe('rgba(1,2,3,0.5)');
    expect(safeColor('expression(alert(1))')).toBeNull();
    expect(safeImageSrc('data:image/png;base64,iVBORw0KGgo=')).not.toBe('');
    expect(safeImageSrc('data:text/html;base64,PHNjcmlwdD4=')).toBe('');
    expect(safeImageSrc('javascript:alert(1)')).toBe('');
  });
});
