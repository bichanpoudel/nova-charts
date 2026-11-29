/** Starter scripts shown in the editor. Original examples written for Papaya Script. */
export const PAPAYA_EXAMPLES: ReadonlyArray<{ id: string; name: string; source: string }> = [
  {
    id: 'blank',
    name: 'New indicator',
    source: `//@version=5
indicator("My indicator", overlay=true)
length = input.int(20, "Length", minval=1)
plot(ta.sma(close, length), "SMA", color=color.orange, linewidth=2)
`,
  },
  {
    id: 'signals',
    name: 'EMA cross signals (fill, markers, colours)',
    source: `//@version=5
indicator("EMA cross signals", shorttitle="Signals", overlay=true)
fastLen = input.int(9, "Fast EMA")
slowLen = input.int(21, "Slow EMA")
fast = ta.ema(close, fastLen)
slow = ta.ema(close, slowLen)
bull = fast > slow
pf = plot(fast, "Fast", color=bull ? color.teal : color.red, linewidth=2)
ps = plot(slow, "Slow", color=color.gray)
fill(pf, ps, color=color.new(color.teal, 85))
plotshape(ta.crossover(fast, slow), "Buy", style=shape.labelup, location=location.belowbar, color=color.teal, text="BUY")
plotshape(ta.crossunder(fast, slow), "Sell", style=shape.labeldown, location=location.abovebar, color=color.red, text="SELL")
bgcolor(ta.crossover(fast, slow) ? color.new(color.teal, 85) : na)
`,
  },
  {
    id: 'rsi-ma',
    name: 'RSI with signal line',
    source: `//@version=5
indicator("RSI + signal", shorttitle="RSI+")
len = input.int(14, "RSI length")
sig = input.int(9, "Signal length")
src = input.source(close, "Source")
r = ta.rsi(src, len)
plot(r, "RSI", color=color.purple, linewidth=2)
plot(ta.ema(r, sig), "Signal", color=color.orange)
hline(70, "Overbought", color=color.red)
hline(50, "Middle", color=color.gray)
hline(30, "Oversold", color=color.green)
`,
  },
  {
    id: 'macd',
    name: 'MACD from scratch',
    source: `//@version=5
indicator("MACD (Papaya)", shorttitle="MACD")
fast = input.int(12, "Fast")
slow = input.int(26, "Slow")
signalLen = input.int(9, "Signal")
macdLine = ta.ema(close, fast) - ta.ema(close, slow)
signal = ta.ema(macdLine, signalLen)
plot(macdLine - signal, "Histogram", style=plot.style_histogram, color=color.teal)
plot(macdLine, "MACD", color=color.blue)
plot(signal, "Signal", color=color.orange)
hline(0, "Zero")
`,
  },
  {
    id: 'trend-follow',
    name: 'Adaptive trailing stop (var state)',
    source: `//@version=5
indicator("Adaptive trailing stop", overlay=true)
mult = input.float(3.0, "ATR multiplier", step=0.5)
len = input.int(14, "ATR length")
a = ta.atr(len)
var float stop = na
var int dir = 1
if na(stop)
    stop := close - mult * a
else if dir == 1
    stop := math.max(stop, close - mult * a)
    if close < stop
        dir := -1
        stop := close + mult * a
else
    stop := math.min(stop, close + mult * a)
    if close > stop
        dir := 1
        stop := close - mult * a
plot(dir == 1 ? stop : na, "Long stop", color=color.green, linewidth=2)
plot(dir == -1 ? stop : na, "Short stop", color=color.red, linewidth=2)
`,
  },
  {
    id: 'custom-fn',
    name: 'User function: Hull of anything',
    source: `//@version=5
indicator("Hull of hl2", overlay=true)
hull(src, len) =>
    half = ta.wma(src, math.floor(len / 2))
    full = ta.wma(src, len)
    ta.wma(2 * half - full, math.floor(math.sqrt(len)))
len = input.int(30, "Length")
h = hull(hl2, len)
plot(h, "Hull", color=h > h[1] ? color.green : color.red, linewidth=2)
`,
  },
  {
    id: 'bands',
    name: 'Bollinger + Keltner squeeze',
    source: `//@version=5
indicator("Squeeze", shorttitle="SQZ")
len = input.int(20, "Length")
[bbMid, bbUp, bbLo] = ta.bb(close, len, 2.0)
[kcMid, kcUp, kcLo] = ta.kc(close, len, 1.5)
squeeze = bbUp < kcUp and bbLo > kcLo
mom = ta.linreg(close - math.avg(ta.highest(high, len), ta.lowest(low, len), ta.sma(close, len)), len, 0)
plot(mom, "Momentum", style=plot.style_columns, color=color.teal)
plot(squeeze ? 0 : na, "Squeeze on", color=color.red, linewidth=3)
`,
  },
  {
    id: 'breakout-count',
    name: 'Breakout counter (loops, switch)',
    source: `//@version=5
indicator("Breakout strength", shorttitle="BRK")
lookback = input.int(20, "Lookback")
mode = input.string("Close", "Compare", options=["Close", "High/Low"])
count = 0
for i = 1 to lookback
    ref = switch mode
        "Close" => close[i]
        => high[i]
    if close > ref
        count += 1
plot(count / lookback * 100, "Strength %", color=color.blue, linewidth=2)
hline(80, "Strong")
hline(20, "Weak")
`,
  },
  {
    id: 'crosses',
    name: 'EMA cross with bars-since',
    source: `//@version=5
indicator("EMA cross age", shorttitle="Cross age")
f = ta.ema(close, input.int(9, "Fast"))
s = ta.ema(close, input.int(21, "Slow"))
up = ta.crossover(f, s)
dn = ta.crossunder(f, s)
plot(ta.barssince(up), "Bars since bull cross", color=color.green)
plot(ta.barssince(dn), "Bars since bear cross", color=color.red)
`,
  },
];
