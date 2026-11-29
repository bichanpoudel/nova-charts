import { describe, expect, it } from 'vitest';
import type { BarColumns } from '@nova-charts/core';
import { computeIndicator, registerBuiltInIndicators, ta } from '@nova-charts/indicators';
import { compile, PAPAYA_EXAMPLES, papayaIndicator, type PapayaError } from './index';

registerBuiltInIndicators();

function bars(n: number, seed = 3): BarColumns {
  let x = seed;
  let p = 100;
  const c: number[] = [];
  for (let i = 0; i < n; i++) {
    x = (x * 1103515245 + 12345) % 2147483648;
    p *= 1 + (x / 2147483648 - 0.5) * 0.02;
    c.push(p);
  }
  const f = (g: (v: number, i: number) => number): Float64Array => Float64Array.from(c, g);
  return {
    time: f((_, i) => Date.UTC(2026, 0, 5) + i * 3_600_000),
    open: f((v, i) => (i ? c[i - 1]! : v)),
    high: f((v, i) => Math.max(v, i ? c[i - 1]! : v) * 1.002),
    low: f((v, i) => Math.min(v, i ? c[i - 1]! : v) * 0.998),
    close: Float64Array.from(c),
    volume: f((_, i) => 1000 + ((i * 37) % 500)),
    length: n,
  };
}

const B = bars(600);
const run = (src: string, inputs = {}) => compile(src).run(B, { inputs, intervalMs: 3_600_000 });
const close = (a: number, b: number) => (Number.isNaN(a) && Number.isNaN(b)) || Math.abs(a - b) < 1e-9 * Math.max(1, Math.abs(b));

describe('Papaya Script', () => {
  it('parses metadata: title, overlay, inputs, plots, hlines', () => {
    const s = compile(PAPAYA_EXAMPLES.find((e) => e.id === 'rsi-ma')!.source);
    expect(s.meta.title).toBe('RSI + signal');
    expect(s.meta.short).toBe('RSI+');
    expect(s.meta.overlay).toBe(false);
    expect(s.meta.inputs.map((i) => [i.key, i.kind, i.default])).toEqual([
      ['rsi_length', 'int', 14],
      ['signal_length', 'int', 9],
      ['source', 'source', 'close'],
    ]);
    expect(s.meta.plots.map((p) => p.title)).toEqual(['RSI', 'Signal']);
    expect(s.meta.hlines).toHaveLength(3);
  });

  it('ta functions match the indicator library bar for bar', () => {
    const r = run(`indicator("t")
plot(ta.sma(close, 20))
plot(ta.ema(close, 20))
plot(ta.rsi(close, 14))
plot(ta.wma(close, 10))
plot(ta.hma(close, 16))
plot(ta.atr(14))
plot(ta.stdev(close, 20))
plot(ta.linreg(close, 25, 0))
plot(ta.highest(high, 10))
plot(ta.cci(hlc3, 20))`);
    const c = B.close;
    const ref = [ta.sma(c, 20), ta.ema(c, 20), ta.rsi(c, 14), ta.wma(c, 10), ta.hma(c, 16), ta.atr(B, 14), ta.stdev(c, 20), ta.linreg(c, 25), ta.highest(B.high, 10), computeIndicator('cci', B).v!];
    ref.forEach((a, k) => {
      for (let i = 0; i < 600; i++) expect(close(r.plots[k]![i]!, a[i]!), `plot ${k} bar ${i}: ${r.plots[k]![i]} vs ${a[i]}`).toBe(true);
    });
  });

  it('macd tuple and bb tuple destructure', () => {
    const r = run(`indicator("t")
[m, s, h] = ta.macd(close, 12, 26, 9)
plot(h)
[mid, up, lo] = ta.bb(close, 20, 2)
plot(up - lo)`);
    const ref = computeIndicator('macd', B);
    expect(close(r.plots[0]![599]!, ref.hist![599]!)).toBe(true);
    const bb = computeIndicator('bollinger', B);
    expect(close(r.plots[1]![599]!, bb.upper![599]! - bb.lower![599]!)).toBe(true);
  });

  it('history operator, var persistence and := reassignment', () => {
    const r = run(`indicator("t")
var count = 0
count := count + 1
x = close - close[1]
plot(count)
plot(x)
plot(x[2])
plot((high - low)[1])`);
    expect(r.plots[0]![0]).toBe(1);
    expect(r.plots[0]![599]).toBe(600);
    expect(Number.isNaN(r.plots[1]![0]!)).toBe(true);
    expect(close(r.plots[1]![10]!, B.close[10]! - B.close[9]!)).toBe(true);
    expect(close(r.plots[2]![10]!, B.close[8]! - B.close[7]!)).toBe(true);
    expect(close(r.plots[3]![10]!, B.high[9]! - B.low[9]!)).toBe(true);
  });

  it('non-var variables reset each bar; if-expressions, ternary, na handling', () => {
    const r = run(`indicator("t")
y = 0
if close > open
    y := 1
z = if close > open
    10
else
    -10
plot(y)
plot(z)
plot(nz(close[1000], 5))
plot(na(close[1000]) ? 1 : 0)`);
    for (let i = 1; i < 50; i++) {
      const up = B.close[i]! > B.open[i]!;
      expect(r.plots[0]![i]).toBe(up ? 1 : 0);
      expect(r.plots[1]![i]).toBe(up ? 10 : -10);
    }
    expect(r.plots[2]![10]).toBe(5);
    expect(r.plots[3]![10]).toBe(1);
  });

  it('user functions keep per-call-site history', () => {
    const r = run(`indicator("t")
prevDiff(src) =>
    src - src[1]
plot(prevDiff(close))
plot(prevDiff(open))`);
    expect(close(r.plots[0]![5]!, B.close[5]! - B.close[4]!)).toBe(true);
    expect(close(r.plots[1]![5]!, B.open[5]! - B.open[4]!)).toBe(true);
  });

  it('for loops, while, break, switch, arrays', () => {
    const r = run(`indicator("t")
s = 0.0
for i = 0 to 4
    s += close[i]
plot(s / 5)
k = 0
while k < 100
    k += 7
    if k > 30
        break
plot(k)
m = switch
    close > open => 1
    => 2
plot(m)
a = array.new_float(0)
array.push(a, 3)
array.push(a, 5)
plot(array.sum(a) + array.size(a))`);
    expect(close(r.plots[0]![599]!, ta.sma(B.close, 5)[599]!)).toBe(true);
    expect(r.plots[1]![0]).toBe(35);
    expect(r.plots[3]![10]).toBe(10);
  });

  it('inputs flow through and change results', () => {
    const src = `indicator("t")
l = input.int(10, "Len")
plot(ta.sma(close, l))`;
    expect(close(run(src, { len: 30 }).plots[0]![599]!, ta.sma(B.close, 30)[599]!)).toBe(true);
    expect(close(run(src).plots[0]![599]!, ta.sma(B.close, 10)[599]!)).toBe(true);
  });

  it('crossover / barssince / valuewhen / pivots', () => {
    const r = run(`indicator("t")
f = ta.ema(close, 5)
s = ta.ema(close, 20)
plot(ta.crossover(f, s) ? 1 : 0)
plot(ta.barssince(ta.crossover(f, s)))
plot(ta.pivothigh(high, 3, 3))`);
    const fe = ta.ema(B.close, 5);
    const se = ta.ema(B.close, 20);
    for (let i = 21; i < 600; i++) expect(r.plots[0]![i]).toBe(fe[i]! > se[i]! && fe[i - 1]! <= se[i - 1]! ? 1 : 0);
    expect(r.plots[2]!.some(Number.isFinite)).toBe(true);
  });

  it('every example compiles and runs, producing finite values', () => {
    for (const ex of PAPAYA_EXAMPLES) {
      const s = compile(ex.source);
      const r = s.run(B, { intervalMs: 3_600_000 });
      expect(r.plots.length, ex.id).toBeGreaterThan(0);
      expect(r.plots.some((p) => p.some(Number.isFinite)), ex.id).toBe(true);
    }
  });

  it('reports errors with line and column', () => {
    const bad = (src: string): PapayaError => {
      try {
        compile(src);
      } catch (e) {
        return e as PapayaError;
      }
      throw new Error('expected an error');
    };
    expect(bad('indicator("x")\nplot(foo)').line).toBe(2);
    expect(bad('x = (1 + 2\nplot(x)').message).toMatch(/Expected/);
    expect(bad('plot(ta.nosuch(close))').message).toMatch(/Unknown function "ta.nosuch"/);
    expect(bad('y := 1').message).toMatch(/must be declared/);
    expect(bad('plot(ta.sma(close, 10, 5))').message).toMatch(/at most 2/);
  });

  it('unsupported visuals warn instead of failing', () => {
    const s = compile('indicator("t", overlay=true)\nlabel.new(bar_index, high, "x")\nbarcolor(color.red)\nplot(close)');
    expect(s.meta.warnings.join(' ')).toMatch(/label.new/);
    expect(s.meta.overlay).toBe(true);
    expect(s.run(B).plots[0]![10]).toBe(B.close[10]);
  });

  it('plotshape, plotchar, bgcolor, fill and per-bar colours', () => {
    const s = compile(`indicator("sig", overlay=true)
f = ta.ema(close, 5)
sl = ta.ema(close, 20)
p1 = plot(f, "Fast", color=f > sl ? color.green : color.red)
p2 = plot(sl, "Slow", color=color.gray)
fill(p1, p2, color=color.new(color.blue, 85))
plotshape(ta.crossover(f, sl), "Buy", style=shape.triangleup, location=location.belowbar, color=color.green, text="B", size=size.small)
plotchar(ta.crossunder(f, sl), "Sell", "▼", location.abovebar, color.red)
bgcolor(close > open ? color.new(color.green, 90) : na)`);
    expect(s.meta.fills).toHaveLength(1);
    const r = s.run(B, { intervalMs: 3_600_000 });
    expect(r.colorSeries[0]).not.toBeNull();
    expect(r.colorSeries[1]).toBeNull();
    const fe = ta.ema(B.close, 5);
    const se = ta.ema(B.close, 20);
    expect(r.colorSeries[0]![300]).toBe(fe[300]! > se[300]! ? '#4CAF50' : '#F23645');
    const buys = r.marks.filter((m) => m.shape === 'triangleup');
    const sells = r.marks.filter((m) => m.shape === 'char');
    expect(buys.length).toBeGreaterThan(0);
    expect(sells.length).toBeGreaterThan(0);
    expect(buys[0]).toMatchObject({ at: 'below', text: 'B', size: 8 });
    for (const m of buys) expect(fe[m.index]! > se[m.index]! && fe[m.index - 1]! <= se[m.index - 1]!).toBe(true);
    expect(r.background![10]).toBe(B.close[10]! > B.open[10]! ? 'rgba(76,175,80,0.1)' : null);
    const def = papayaIndicator('papaya:sig', '', s);
    const out = def.compute({ ...B, intervalMs: 3_600_000 }, {});
    expect(Array.isArray(out) ? null : out.fills).toEqual([{ a: 'plot0', b: 'plot1', color: 'rgba(41,98,255,0.15)' }]);
  });

  it('becomes an indicator definition', () => {
    const def = papayaIndicator('papaya:test', PAPAYA_EXAMPLES.find((e) => e.id === 'rsi-ma')!.source);
    expect(def.category).toBe('scripts');
    const out = def.compute({ ...B, intervalMs: 3_600_000 }, { rsi_length: 14, signal_length: 9, source: 'close' });
    const plots = Array.isArray(out) ? out : out.plots;
    expect(close(plots[0]![599]!, ta.rsi(B.close, 14)[599]!)).toBe(true);
    expect(Array.isArray(out) ? [] : out.levels).toEqual([70, 50, 30]);
  });

  it('stops runaway scripts and recursion', () => {
    const slow = compile(`indicator("t")
s = 0.0
for i = 0 to 50000
    s += math.sqrt(i)
plot(s)`);
    expect(() => slow.run(bars(20_000), { timeLimitMs: 200 })).toThrow(/ran longer/);
    const rec = compile(`indicator("t")
f(x) =>
    f(x + 1)
plot(f(1))`);
    expect(() => rec.run(B)).toThrow(/too deeply/);
  });

  it('runs 20k bars of a typical script quickly', () => {
    const big = bars(20_000);
    const s = compile(PAPAYA_EXAMPLES.find((e) => e.id === 'macd')!.source);
    const t = performance.now();
    s.run(big, { intervalMs: 3_600_000 });
    expect(performance.now() - t).toBeLessThan(1500);
  });
});
