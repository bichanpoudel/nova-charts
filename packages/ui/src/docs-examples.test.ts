/**
 * Keeps the examples in docs/ honest: each block mirrors a snippet from
 * docs/DATA-ADAPTERS.md, docs/DRAWINGS.md or docs/AUTOMATION.md.
 */
import { describe, expect, it } from 'vitest';
import { intervalToMs, parseInterval, type Bar } from '@nova-charts/core';
import { barsToColumns, type DataAdapter, type SymbolInfo } from '@nova-charts/data';
import { allTools, DrawingManager, getTool, make, registerBuiltInTools } from '@nova-charts/drawings';

class StaticAdapter implements DataAdapter {
  readonly id = 'static';
  readonly name = 'Local data';
  constructor(
    private info: SymbolInfo,
    private bars: Bar[],
  ) {}
  async searchSymbols() {
    const { symbol, ticker, name, exchange, type } = this.info;
    return [{ symbol, ticker, name, exchange, type }];
  }
  async resolveSymbol() {
    return this.info;
  }
  async getBars(_s: SymbolInfo, _i: string, from: number, to: number) {
    const slice = this.bars.filter((b) => b.time >= from && b.time <= to);
    return { bars: barsToColumns(slice), noData: !this.bars.some((b) => b.time < from) };
  }
  subscribe() {
    return 'none';
  }
  unsubscribe() {}
}

const INFO: SymbolInfo = {
  symbol: 'LOCAL:TEST', ticker: 'TEST', name: 'Test', description: 'Test', exchange: 'LOCAL', type: 'crypto', currency: 'USD',
  timezone: 'Etc/UTC', session: { kind: '24x7' }, pricePrecision: 2, minMove: 0.01, hasVolume: true,
  supportedIntervals: ['1m', '5m', '15m', '1h', '4h', '1D', '1W'],
};

describe('docs examples', () => {
  it('static adapter returns sorted columns and noData correctly', async () => {
    const t0 = Date.UTC(2026, 0, 1);
    const bars: Bar[] = Array.from({ length: 10 }, (_, i) => ({ time: t0 + i * 60_000, open: 1, high: 2, low: 0.5, close: 1.5, volume: 10 }));
    const a = new StaticAdapter(INFO, bars);
    const r = await a.getBars(await a.resolveSymbol(), '1m', t0 + 2 * 60_000, t0 + 5 * 60_000);
    expect(r.bars.length).toBe(4);
    expect(r.bars.time[0]).toBe(t0 + 2 * 60_000);
    expect(r.noData).toBe(false);
    expect((await a.getBars(INFO, '1m', t0, t0)).noData).toBe(true);
  });

  it('documented interval strings parse', () => {
    for (const i of ['1T', '5s', '1m', '15m', '4h', '1D', '1W', '1M', ...INFO.supportedIntervals]) expect(() => parseInterval(i)).not.toThrow();
    expect(intervalToMs('4h')).toBe(4 * 3_600_000);
    expect(() => parseInterval('60')).toThrow();
  });

  it('every tool id listed in DRAWINGS.md exists', () => {
    registerBuiltInTools();
    const ids =
      'trend-line ray extended-line info-line trend-angle horizontal-line horizontal-ray vertical-line cross-line parallel-channel regression-trend flat-top-bottom disjoint-channel fib-retracement fib-extension fib-channel fib-time-zone fib-speed-fan fib-circles fib-spiral gann-box gann-fan gann-square xabcd cypher head-shoulders abcd triangle-pattern three-drives elliott-impulse elliott-correction long-position short-position risk-reward position-size projection anchored-vwap fixed-range-volume-profile price-range date-range date-price-range rectangle rotated-rectangle circle ellipse triangle polyline path arc curve brush highlighter arrow text anchored-text note price-note callout comment price-label signpost flag-mark pin table image emoji';
    for (const id of ids.split(' ')) expect(getTool(id), id).toBeDefined();
    expect(allTools().length).toBeGreaterThanOrEqual(96);
  });

  it('make() + serialize format round-trips through DrawingManager.parse', () => {
    registerBuiltInTools();
    const line = make('trend-line', [
      { time: Date.UTC(2026, 10, 2), price: 101.5 },
      { time: Date.UTC(2026, 10, 20), price: 118 },
    ], { color: '#f5a623', width: 2 });
    expect(line.style.color).toBe('#f5a623');
    const json = JSON.stringify({ format: 'nova-drawings', version: 1, drawings: [line] });
    const back = DrawingManager.parse(json);
    expect(back[0]?.points).toEqual(line.points);
    expect(back[0]?.style.width).toBe(2);
  });
});

describe('README examples', () => {
  it('the Papaya snippet compiles, its input key comes from the title ("length"), and it runs as an indicator', async () => {
    const { compile, papayaIndicator } = await import('@nova-charts/papaya');
    const { computeIndicator, registerIndicator, registerBuiltInIndicators } = await import('@nova-charts/indicators');
    const src = `
//@version=5
indicator("My RSI")
len = input.int(14, "Length")
plot(ta.rsi(close, len), "RSI")
`;
    expect(compile(src).meta.inputs.map((i) => i.key)).toEqual(['length']);
    registerBuiltInIndicators();
    registerIndicator(papayaIndicator('papaya:readme-rsi', src));
    const n = 60;
    const close = Float64Array.from({ length: n }, (_, i) => 100 + Math.sin(i / 4) * 5);
    const cols = { time: Float64Array.from({ length: n }, (_, i) => i * 60_000), open: close, high: close, low: close, close, volume: new Float64Array(n).fill(1), length: n };
    const mine = Object.values(computeIndicator('papaya:readme-rsi', cols, { length: 14 }))[0]!;
    const builtIn = computeIndicator('rsi', cols, { length: 14 })['v']!;
    expect(mine[n - 1]).toBeCloseTo(builtIn[n - 1]!, 6);
  });
});
