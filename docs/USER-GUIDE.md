# User guide

Everything you can do in the Nova Charts terminal, screen by screen. Press **?** at any time to see the keyboard shortcuts, or **Ctrl+K** to search every command.

## The screen

```
┌ Top bar: logo · symbol · interval · chart type · Indicators ⌄ · alerts · replay · undo/redo · grid · layout name ⌄ · settings · [sidebar] ┐
│ Drawing │ Chart (price pane + indicator panes)                                       │ Panel       │ Rail     │
│ toolbar │ news and events markers along the bottom                                   │ (watchlist, │ (icons)  │
│ (‹ hide)│                                                                            │ alerts…)    │          │
└ Bottom bar: Papaya Script · date ranges · go to date · clock and time zone · sessions · Auto / Log / % / Lock ┘
```

### On a phone

The chart fills the screen. The bar at the bottom opens the drawing tools (**Draw**), **Indicators**, **Alerts**, the side **Panels** (watchlist, data window, news, analyzer, scripts) and **Settings**. Pick a tool and the tools close, then tap the chart to place each point. Undo, layouts and bar replay are in the **⋯** menu at the top right. The row above the bar scrolls sideways to the clock and price scale options.

## Symbols and timeframes

- **Change symbol:** click the symbol in the top bar, press **/**, or just start typing a ticker. Use the exchange and type filters in the search box; recent symbols appear first.
- **Compare:** the **+** next to the symbol overlays other symbols as lines (shown as percent change).
- **Interval:** pick one from the top bar, or type a number on the chart (`5` then Enter = 5 minutes; `4h`, `1D`, `1W` work too). The interval button shows the current one (D, 4h, 15m…); its menu groups intervals by unit (click a heading to fold it). Star intervals to keep them as one-click buttons next to it.
- **Date range:** the bottom bar's 1D … All buttons pick a sensible interval and zoom to that period. The calendar button (Alt+G) jumps to a date.

## Moving around the chart

| Action | How |
| --- | --- |
| Scroll in time | Drag the chart, ← →, or Shift+wheel |
| Zoom | Wheel (keeps the latest bar fixed) or Ctrl+wheel (zooms at the pointer), ↑ ↓, pinch on touch |
| Scale prices | Drag the price axis; double-click it to return to auto-scale |
| Back to now | End, or the round "go to live" button |
| Reset everything | Alt+R |
| Read a price | Move the pointer: the crosshair label shows the exact price under it (switch to *Magnet* in settings to snap to open/high/low/close) |

## Chart types

Candles, hollow candles, bars, line (with markers, step), area, HLC area, baseline, columns, high-low, Heikin Ashi, Renko, Kagi, Line break, Range, Point & figure. Choose from the chart-type button. Chart templates (the ⌄ next to Indicators) save a style and scale combination for reuse.

## Indicators

- **Add:** **Indicators** in the top bar or **Ctrl+I**. Search by name, browse categories, press Enter or click to add. Star (☆) your favourites to keep them at the top. The full list is in [reference/INDICATORS.md](reference/INDICATORS.md).
- **Legend:** each indicator shows its values at the crosshair. Hover a legend row for:
  - 👁 hide/show · ⚙ settings · ✕ remove;
  - on indicators in their own pane, also ▲ ▼ move the pane and ⤢ maximize it (the other panes collapse; click ⤢ again to restore).
- **Settings:** change inputs and colours; **Defaults** resets them. Every change can be undone (Ctrl+Z).
- **Clean chart:** **double-click the chart** to clear every indicator off the canvas: panes, lines and legends. Double-click again, or click the "N indicators hidden" pill, to bring them back.
- **Collapse** the on-chart legend with its "Collapse" toggle when you run many overlays.

## Drawing

The left toolbar groups 96 tools: lines and channels, pitchforks, Fibonacci and Gann, patterns and Elliott waves, forecasting and positions (long/short with risk-reward), volume profiles and VWAP, measurers, shapes and brushes, text and notes, emoji, and risk and reward calculators. The full list is in [reference/DRAWING-TOOLS.md](reference/DRAWING-TOOLS.md).

- Click a group to use its last tool; click its small corner arrow for every tool in the group (with a search box). Star tools to put them on a floating favourites bar.
- **Shift** while drawing snaps angles; **Alt** bypasses the magnet; **Shift+drag** on the chart measures quickly.
- Click a drawing to select it: a floating toolbar changes colour, width, style and lock state. Drag the round handles to reshape it. Double-click for full settings (Fibonacci levels, text, visibility per timeframe).
- Brushes stay on for several strokes; press Esc or pick another tool to stop. Drag either end of a stroke to stretch it.
- Text tools (text, note, callout, comment, signpost…) open an editor where you place them. It grows as you type; Enter finishes, Shift+Enter starts a new line, Esc cancels. Double-click a text drawing to edit it again.
- The stickers fly-out has emoji (tabs jump between groups) and monochrome symbols (★ ▲ ▼ ✓ ⚑…), which take the drawing colour.
- **Long / short position:** drag the left-edge handles to set the target and stop, the middle-left handle to move the entry, and the square right-edge handle to change the width. The box shows risk:reward, quantity from your account size and risk %, and live P&L.
- **Ctrl+C / Ctrl+V / Ctrl+D** copy, paste and clone; **Del** deletes. **Ctrl+drag** selects several.
- The **object tree** (bottom of the toolbar) lists every drawing and indicator, with show, lock and delete controls.
- **Chart Analyzer** (scan icon in the right rail) runs smart analyses on the visible range: find trendlines, support and resistance zones, supply and demand, order blocks, fair value gaps, BOS/CHoCH, equal highs and lows, liquidity sweeps, session boxes and harmonic patterns in the visible range.
- Drawings belong to the symbol: they appear on every chart and timeframe showing it.

## Alerts

- **Create:** the alarm-clock button, **Alt+A**, or right-click the chart → *Add alert at …* (pre-filled with that price).
- Conditions: crosses, crosses up, crosses down, is above, is below. Choose *Once* or *Every time* (at most once a minute).
- When an alert fires you get an in-app notice (the bell keeps a history), an optional sound and an optional desktop notification.
- Active alerts appear as dashed amber lines on the chart. Pause, resume or delete them in the Alerts window.
- Alerts run while the terminal is open in your browser.

## Bar replay

1. Click the replay button in the top bar.
2. Click the bar to start from. Everything after it disappears.
3. **▶** plays (Space), **▶|** steps one bar (Shift+→); choose 1–20 bars per second. Indicators update bar by bar.
4. **⇤ Start** picks a new starting bar; **✕** returns to live data.

## Right sidebar

The icon rail on the right is always available. Hide it with **»** at the bottom of the rail (or the button at the far right of the top bar); a small tab on the chart's right edge brings it back. Click an icon to open its panel, click it again to fold the panel back into the rail.

- **Watchlist** (Alt+W): each symbol's last price and change since the previous close, updating live. Click a row to open that symbol; **+** adds symbols; hover a row to remove it.
- **Alerts:** your price alerts with pause/resume switches; **+** creates one.
- **Data window:** date, open, high, low, close, change and volume of the bar under the cursor (or the last bar), plus every indicator's values.
- **Object tree:** every drawing on the chart: rename, hide, lock, reorder, group.
- **News and events:** earnings, dividends, rights, meetings and headlines for the current symbol, newest first, filtered by All / Corporate / News. Click one to scroll the chart to it.
- **Papaya Script:** your scripts (add to chart, open in the editor, delete) and the examples; opening an example saves a copy you can change. The editor opens under the chart.

## News and events on the chart

When the data source provides them, events appear as small lettered circles along the bottom of the price pane: **E** earnings, **D** dividend, **R** rights, **B** bonus, **S** split, **M** meeting, **N** news; a number means several events on nearby bars. Hover a circle for the details. Turn them off in chart settings (*Events*). The demo's events are simulated and say so.

## Volume

Volume has its own legend row under the price line: hover it to hide or show volume (or to open chart settings). A hidden volume keeps its row, greyed, with a crossed eye.

## Drawing toolbar

The small **‹** tab at the bottom-left of the chart hides the drawing toolbar for more room; **›** brings it back. The toolbar has zoom in (drag a box) and zoom out buttons. The mouse wheel zooms about 10% per notch.

## Papaya Script: your own indicators

Click **Papaya Script** in the bottom bar. Write an indicator in a language compatible with Pine Script® syntax, or start from an example, then press **Ctrl+Enter** to put it on the chart. Errors show live with their line number. Saved scripts appear in the Indicators dialog under *Papaya scripts*. Language guide: [PAPAYA-SCRIPT.md](PAPAYA-SCRIPT.md).

## Layouts

- **Grid:** the grid button splits the screen into 2–16 charts. The active chart has a highlighted frame; symbols, intervals, crosshair and drawings can be synced.
- **Save:** Ctrl+S (autosave is on by default). Click the layout name at the top right for *Save as*, *Rename…*, *Make a copy*, *Export* and *Import*; a small dot after the name means unsaved changes. **.** opens the layout list.
- **Indicator templates:** the ⌄ next to *Indicators* saves the indicators on the chart (with their settings and colours) as a template and adds them to any chart in one click.
- **Snapshots:** the camera button (Alt+S) downloads or copies an image of the chart.

## About the link in the corner

The small candle mark at the bottom left of the chart is the project's link: hover it to see "Nova Charts · open source", click it to open the code on GitHub. Site owners can remove it.

Indicator settings (gear in the legend, or double-click the legend): **Inputs** for lengths and sources, **Style** to switch single lines off and pick each line's colour and thickness. A hidden indicator keeps its name, greyed, with a crossed-out eye; click the eye to show it again. The green dot next to the symbol is the market status; hover it for hours and the time to the next open or close.

## Chart settings

The gear button: candle colours, background, grid lines, axis text size (Small to Huge), volume, last-price line, bar countdown, and crosshair mode. Changes apply immediately to every chart; **Reset to defaults** undoes them.

## Keyboard shortcuts

| Keys | Action |
| --- | --- |
| Ctrl+K | Command palette |
| / or any letter | Symbol search |
| Ctrl+I | Indicators |
| Alt+A | Alerts |
| Alt+W | Watchlist |
| A number | Change interval |
| Ctrl+S / . | Save / open layout |
| Ctrl+Z / Ctrl+Y | Undo / redo |
| Shift+F | Fullscreen |
| Alt+S | Snapshot |
| Alt+R / Alt+G / Alt+I | Reset view / go to date / invert scale |
| End / Home | Latest / first bar |
| Alt+T, H, J, V, C, F | Trend line, horizontal line, horizontal ray, vertical line, cross line, Fib retracement |
| Alt+Shift+R | Rectangle |
| Del, Ctrl+C/V/D | Delete, copy, paste, clone drawings |
| Space, Shift+→ | Replay play/pause, next bar |
| Double-click chart | Hide/show indicators |
| ? | All shortcuts |
