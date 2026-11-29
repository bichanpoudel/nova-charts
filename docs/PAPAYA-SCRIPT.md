# Papaya Script

Papaya Script is the scripting language for writing your own indicators in Nova Charts. It is **compatible with Pine Script® syntax**: most indicator scripts written for Pine Script version 5, by hand or by an AI assistant, run unchanged.

> Pine Script® is a trademark of TradingView, Inc. Papaya Script is an independent implementation and is not affiliated with, endorsed by or connected to TradingView. It shares no code with TradingView products.

## Where to write scripts

- **In the terminal:** click **Papaya Script** at the left of the bottom bar, use the command palette (Ctrl+K, "Papaya"), or choose **+ New Papaya script** in the Indicators dialog.
- **In code:** `compile(source).run(bars)` from `@nova-charts/papaya`, or `papayaIndicator(id, source)` to get an indicator definition that works like a built-in.

Editor keys: **Ctrl+S** save · **Ctrl+Enter** save and add to the chart · **Ctrl+/** comment lines · **Tab / Shift+Tab** indent · **Enter** keeps indentation (and indents after `=>`, `if`, `for`…) · autocomplete appears as you type (**Enter/Tab** to accept). Errors show live with their line; click the error to jump there.

Saved scripts are listed under **Papaya scripts** in the Indicators dialog. A script added to a chart is stored inside the layout, so shared or exported layouts keep working on other machines.

## A first script

```
//@version=5
indicator("RSI + signal", shorttitle="RSI+")
len = input.int(14, "RSI length", minval=1)
src = input.source(close, "Source")
r = ta.rsi(src, len)
plot(r, "RSI", color=color.purple, linewidth=2)
plot(ta.ema(r, 9), "Signal", color=color.orange)
hline(70, "Overbought")
hline(30, "Oversold")
```

`overlay=true` in `indicator()` draws on the price pane; otherwise the script gets its own pane. Every `input.*` becomes a field in the indicator's settings dialog.

## How it runs: bar by bar

The script runs once per bar, oldest first. Every variable is a **series**: it keeps its value on every bar.

- `close[1]` is the previous bar's close; `x[2]` is `x` two bars ago; `(high - low)[1]` works on any expression.
- `x = ...` recalculates on every bar. A variable that is not assigned on a bar is `na`.
- `var x = 0` initialises once and keeps its value from bar to bar. Change it with `x := x + 1`, `x += 1` and so on.
- Built-in functions keep their own state per call site, so `ta.ema(close, 9)` and `ta.ema(close, 21)` don't interfere. A user function called from two places has separate history at each place.
- `na` is "no value". Arithmetic with `na` gives `na`, and comparisons with `na` are false. Use `na(x)`, `nz(x, 0)` or `fixnan(x)`.

## Language

| Feature | Syntax |
| --- | --- |
| Declarations | `x = 1`, `float x = na`, `var int count = 0`, `varip` (same as `var`) |
| Reassignment | `x := 2`, `x += 1`, `-=`, `*=`, `/=`, `%=` |
| Operators | `+ - * / %`, `== != < > <= >=`, `and or not`, `cond ? a : b`, `x[n]` |
| If | `if cond` / `else if` / `else`, as a statement or a value: `y = if c` + indented branches |
| Loops | `for i = 0 to 10 by 2`, `for x in arr`, `for [i, x] in arr`, `while cond`, `break`, `continue` |
| Switch | `switch x` with `"a" => ...` and `=> default`; `switch` with conditions only |
| Functions | `f(a, b = 2) => a + b`, or a multi-line body whose last line is the result |
| Tuples | `[mid, up, lo] = ta.bb(close, 20, 2)`; return `[a, b]` from your own functions |
| Literals | `1`, `1.5e3`, `"text"`, `true`, `na`, `#FF8800`, `#FF880080` |
| Comments | `// ...` (`//@version=5` is accepted and ignored) |

Type keywords (`int`, `float`, `bool`, `string`, `color`, `series`, `simple`, `const`, `array<float>`) are accepted and ignored: types are checked when the script runs.

## Built-ins

**Bar data:** `open high low close volume hl2 hlc3 ohlc4 hlcc4 time time_close bar_index last_bar_index`.

**Declarations and output:** `indicator(title, shorttitle, overlay, precision)` (`study` and `strategy` are accepted too), `plot(series, title, color, linewidth, style)`, `hline(price, title, color)`. Plot styles: `plot.style_line`, `style_linebr`, `style_stepline`, `style_histogram`, `style_columns`, `style_area`, `style_circles` (drawn as a line).

**Inputs:** `input.int`, `input.float`, `input.bool`, `input.string(…, options=[…])`, `input.source`, `input.color`, `input.timeframe`, and plain `input()`. Named arguments `minval`, `maxval`, `step` and `options` are honoured.

**ta:** `sma ema rma wma hma vwma swma alma linreg stdev variance dev highest lowest highestbars lowestbars range median change mom roc rsi tr atr macd bb bbw kc stoch cci mfi wpr cmo tsi cum crossover crossunder cross rising falling barssince valuewhen pivothigh pivotlow percentrank correlation vwap sar supertrend dmi`, plus the variables `ta.tr ta.obv ta.vwap ta.accdist`. Formulas match the built-in indicator library bar for bar; the tests check this.

**math:** `abs max min avg pow sqrt log log10 exp floor ceil round sign sin cos tan asin acos atan todegrees toradians sum random round_to_mintick`, constants `math.pi math.e math.phi math.rphi`.

**Other:** `nz na fixnan int float bool`, `str.tostring str.format str.length str.upper str.lower str.contains`, `color.new color.rgb` and the named colours (`color.red`, `color.teal`…), `array.new_float/new_int/new_bool/new_string/from/size/get/set/push/pop/shift/unshift/insert/remove/clear/first/last/includes/indexof/reverse/sort/copy/slice/sum/avg/max/min/stdev`, `barstate.isfirst/islast/isconfirmed/isrealtime/ishistory/isnew`, `timeframe.period/multiplier/isintraday/isdaily/isweekly/ismonthly/isseconds/isminutes`, `syminfo.ticker/tickerid/mintick`, `year month dayofmonth dayofweek hour minute` (UTC).

The editor's **Reference** panel lists every function with its parameters.

## Not supported yet

These are accepted but not drawn (a warning shows in the editor): `plotshape`, `plotchar`, `plotarrow`, `plotcandle`, `bgcolor`, `barcolor`, `fill`, `label.*`, `line.*`, `box.*`, `table.*`, `alert*`, `strategy.*` orders.

These raise a clear error: `import` of libraries, user-defined `type`s and methods, `request.security` (other symbols or timeframes), and named arguments when calling your own functions.

A colour that changes per bar (for example `color = close > open ? green : red`) uses one colour for the whole line for now.

## For AI assistants generating scripts

- Write the `indicator(...)` call first and one `plot()` per output line.
- Use `input.*` for every tunable number, so users can change it in the settings dialog.
- Stick to the built-ins listed above. If a script uses something from "Not supported yet", rewrite that part with plots, or leave it out.
- Indent blocks with 4 spaces. Continue a long expression inside brackets, or indent the continuation by a non-multiple of 4.
- To check a script without the UI:

```ts
import { compile } from '@nova-charts/papaya';
const script = compile(source);          // throws PapayaError with .line and .col on a syntax or name error
console.log(script.meta);                // title, overlay, inputs, plots, hlines, warnings
const { plots } = script.run(bars, { intervalMs: 3_600_000, inputs: { length: 21 } });
```
