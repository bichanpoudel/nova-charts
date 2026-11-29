import type { BarStore } from '../model/bar-store';
import { PointBuffer, RectBatch } from '../render/batch';
import type { DrawContext } from '../render/types';
import type { PriceScale } from '../scales/price-scale';
import type { TimeScale } from '../scales/time-scale';
import type { ChartTheme } from '../theme/theme';
import { sourceValue, type Series, type SeriesType } from './series';

export interface PaintArgs {
  ctx: DrawContext;
  /** Pane rect in chart CSS px. */
  x0: number;
  y0: number;
  width: number;
  height: number;
  ts: TimeScale;
  ps: PriceScale;
  series: Series;
  main: BarStore;
  /** Inclusive main-index range to paint (one bar beyond each visible edge). */
  from: number;
  to: number;
  /** First fully visible main index (reference for percent/baseline). */
  visibleFrom: number;
  theme: ChartTheme;
}

export type SeriesPainter = (a: PaintArgs) => void;

// Reused buffers: painting is single threaded and sequential.
const upA = new RectBatch();
const downA = new RectBatch();
const upB = new RectBatch();
const downB = new RectBatch();
const upC = new RectBatch();
const downC = new RectBatch();
const pts = new PointBuffer();
const mk = new PointBuffer();

function clearAll(): void {
  upA.clear();
  downA.clear();
  upB.clear();
  downB.clear();
  upC.clear();
  downC.clear();
}

/** Per-device-column OHLC aggregation for dense data. Calls `flush` per column. */
function aggregateColumns(
  a: PaintArgs,
  flush: (col: number, open: number, high: number, low: number, close: number, prevClose: number) => void,
): void {
  const { ts, series, from, to } = a;
  const st = series.store;
  const dpr = a.ctx.pixelRatio;
  const ox = a.x0;
  let col = NaN;
  let o = 0;
  let h = 0;
  let l = 0;
  let c = 0;
  let pc = NaN;
  let lastClose = NaN;
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const cc = Math.floor((ox + ts.indexToX(i)) * dpr);
    const hi = st.high[j]!;
    const lo = st.low[j]!;
    if (cc !== col) {
      if (!Number.isNaN(col)) flush(col, o, h, l, c, pc);
      col = cc;
      pc = lastClose;
      o = st.open[j]!;
      h = hi;
      l = lo;
    } else {
      if (hi > h) h = hi;
      if (lo < l) l = lo;
    }
    c = st.close[j]!;
    lastClose = c;
  }
  if (!Number.isNaN(col)) flush(col, o, h, l, c, pc);
}

function bodyGeometry(spacingDev: number, dpr: number): { bodyW: number; wickW: number } {
  const wickW = Math.max(1, Math.floor(dpr));
  let bodyW = Math.max(1, Math.floor(spacingDev * 0.74));
  if (spacingDev >= 4 && bodyW > spacingDev - 1) bodyW = Math.floor(spacingDev - 1);
  if (bodyW > wickW && (bodyW - wickW) % 2 !== 0) bodyW -= 1;
  return { bodyW: Math.max(wickW, bodyW), wickW };
}

const LOD_SPACING_DEV = 2.5;

function paintCandles(a: PaintArgs): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const dpr = ctx.pixelRatio;
  const st = series.store;
  const col = series.colors(theme);
  const oy = a.y0;
  const sd = ts.barSpacing * dpr;
  clearAll();
  if (sd < LOD_SPACING_DEV) {
    aggregateColumns(a, (c, o, h, l, cl) => {
      const y1 = (oy + ps.priceToY(h)) * dpr;
      const y2 = (oy + ps.priceToY(l)) * dpr;
      const top = Math.round(Math.min(y1, y2));
      const bot = Math.round(Math.max(y1, y2));
      (cl >= o ? upA : downA).push(c, top, 1, Math.max(1, bot - top));
    });
    ctx.fillRects(upA, col.wickUp);
    ctx.fillRects(downA, col.wickDown);
    return;
  }
  const { bodyW, wickW } = bodyGeometry(sd, dpr);
  const halfBody = Math.floor(bodyW / 2);
  const halfWick = Math.floor(wickW / 2);
  const hollow = series.type === 'hollow-candles';
  const border = series.options.borderVisible && bodyW > 2;
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const o = st.open[j]!;
    const h = st.high[j]!;
    const l = st.low[j]!;
    const c = st.close[j]!;
    const cx = Math.round((a.x0 + ts.indexToX(i)) * dpr);
    const yh = (oy + ps.priceToY(h)) * dpr;
    const yl = (oy + ps.priceToY(l)) * dpr;
    const yo = (oy + ps.priceToY(o)) * dpr;
    const yc = (oy + ps.priceToY(c)) * dpr;
    const top = Math.round(Math.min(yh, yl));
    const bot = Math.round(Math.max(yh, yl));
    const bTop = Math.round(Math.min(yo, yc));
    let bBot = Math.round(Math.max(yo, yc));
    if (bBot - bTop < 1) bBot = bTop + 1;
    if (hollow) {
      // Colour by close vs previous close; hollow body when close >= open.
      const prev = j > 0 ? st.close[j - 1]! : o;
      const up = c >= prev;
      const filled = c < o;
      const wicks = up ? upA : downA;
      if (filled) {
        wicks.push(cx - halfWick, top, wickW, Math.max(1, bot - top));
        (up ? upB : downB).push(cx - halfBody, bTop, bodyW, bBot - bTop);
      } else {
        if (bTop > top) wicks.push(cx - halfWick, top, wickW, bTop - top);
        if (bot > bBot) wicks.push(cx - halfWick, bBot, wickW, bot - bBot);
        (up ? upC : downC).push(cx - halfBody, bTop, bodyW, bBot - bTop);
      }
      continue;
    }
    const up = c >= o;
    (up ? upA : downA).push(cx - halfWick, top, wickW, Math.max(1, bot - top));
    (up ? upB : downB).push(cx - halfBody, bTop, bodyW, bBot - bTop);
  }
  ctx.fillRects(upA, col.wickUp);
  ctx.fillRects(downA, col.wickDown);
  ctx.fillRects(upB, col.up);
  ctx.fillRects(downB, col.down);
  if (hollow) {
    const w = Math.max(1, Math.floor(dpr));
    ctx.strokeRects(upC, col.up, w);
    ctx.strokeRects(downC, col.down, w);
  }
  if (border) {
    const w = Math.max(1, Math.floor(dpr));
    ctx.strokeRects(upB, col.borderUp, w);
    ctx.strokeRects(downB, col.borderDown, w);
  }
}

function paintBars(a: PaintArgs, withTicks: boolean): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const dpr = ctx.pixelRatio;
  const st = series.store;
  const col = series.colors(theme);
  const oy = a.y0;
  const sd = ts.barSpacing * dpr;
  clearAll();
  if (sd < LOD_SPACING_DEV) {
    aggregateColumns(a, (c, o, h, l, cl) => {
      const y1 = (oy + ps.priceToY(h)) * dpr;
      const y2 = (oy + ps.priceToY(l)) * dpr;
      const top = Math.round(Math.min(y1, y2));
      (cl >= o ? upA : downA).push(c, top, 1, Math.max(1, Math.round(Math.max(y1, y2)) - top));
    });
    ctx.fillRects(upA, col.up);
    ctx.fillRects(downA, col.down);
    return;
  }
  const t = Math.max(1, Math.floor(dpr * (sd / dpr > 14 ? 1.5 : 1)));
  const halfT = Math.floor(t / 2);
  const tick = Math.max(1, Math.round(sd * 0.36));
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const o = st.open[j]!;
    const c = st.close[j]!;
    const cx = Math.round((a.x0 + ts.indexToX(i)) * dpr);
    const y1 = (oy + ps.priceToY(st.high[j]!)) * dpr;
    const y2 = (oy + ps.priceToY(st.low[j]!)) * dpr;
    const top = Math.round(Math.min(y1, y2));
    const bot = Math.round(Math.max(y1, y2));
    const b = c >= o ? upA : downA;
    b.push(cx - halfT, top, t, Math.max(1, bot - top));
    if (withTicks && tick >= 1 && sd >= 3) {
      const yo = Math.round((oy + ps.priceToY(o)) * dpr) - halfT;
      const yc = Math.round((oy + ps.priceToY(c)) * dpr) - halfT;
      b.push(cx - halfT - tick, yo, tick, t);
      b.push(cx - halfT + t, yc, tick, t);
    }
  }
  ctx.fillRects(upA, col.up);
  ctx.fillRects(downA, col.down);
}

/** Fill `pts` with line points (M4 decimation when dense). */
function buildLinePoints(a: PaintArgs): void {
  const { ts, ps, series, from, to } = a;
  const st = series.store;
  const src = series.options.source;
  const dpr = a.ctx.pixelRatio;
  const ox = a.x0;
  const oy = a.y0;
  pts.clear();
  const sd = ts.barSpacing * dpr;
  if (sd >= 2) {
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j < 0) continue;
      const v = sourceValue(st, j, src);
      if (!Number.isFinite(v)) continue;
      pts.push(ox + ts.indexToX(i), oy + ps.priceToY(v));
    }
    return;
  }
  // M4: per device column emit first, min, max, last (in occurrence order).
  let col = NaN;
  let first = 0;
  let last = 0;
  let mn = 0;
  let mx = 0;
  let iMin = 0;
  let iMax = 0;
  const flush = (): void => {
    const x = (col + 0.5) / dpr;
    pts.push(x, oy + ps.priceToY(first));
    if (iMin < iMax) {
      pts.push(x, oy + ps.priceToY(mn));
      pts.push(x, oy + ps.priceToY(mx));
    } else {
      pts.push(x, oy + ps.priceToY(mx));
      pts.push(x, oy + ps.priceToY(mn));
    }
    pts.push(x, oy + ps.priceToY(last));
  };
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const v = sourceValue(st, j, src);
    if (!Number.isFinite(v)) continue;
    const c = Math.floor((ox + ts.indexToX(i)) * dpr);
    if (c !== col) {
      if (!Number.isNaN(col)) flush();
      col = c;
      first = mn = mx = v;
      iMin = iMax = i;
    } else {
      if (v < mn) {
        mn = v;
        iMin = i;
      }
      if (v > mx) {
        mx = v;
        iMax = i;
      }
    }
    last = v;
  }
  if (!Number.isNaN(col)) flush();
}

function paintLine(a: PaintArgs): void {
  const col = a.series.colors(a.theme);
  buildLinePoints(a);
  const lw = a.series.options.lineWidth;
  if (a.series.type === 'step-line' && a.ts.barSpacing * a.ctx.pixelRatio >= 2) {
    mk.clear();
    for (let k = 0; k < pts.count; k++) {
      if (k > 0) mk.push(pts.xs[k]!, pts.ys[k - 1]!);
      mk.push(pts.xs[k]!, pts.ys[k]!);
    }
    a.ctx.polyline(mk.xs, mk.ys, mk.count, { color: col.line, width: lw, join: 'miter', cap: 'butt' });
    return;
  }
  a.ctx.polyline(pts.xs, pts.ys, pts.count, { color: col.line, width: lw });
  if (a.series.type === 'line-markers' && a.ts.barSpacing >= 6) {
    const r = Math.min(3.5, a.ts.barSpacing * 0.22 + lw * 0.5);
    a.ctx.circles(pts.xs, pts.ys, pts.count, r, col.line);
  }
}

function paintArea(a: PaintArgs): void {
  const col = a.series.colors(a.theme);
  buildLinePoints(a);
  if (pts.count === 0) return;
  let minY = Infinity;
  for (let k = 0; k < pts.count; k++) if (pts.ys[k]! < minY) minY = pts.ys[k]!;
  const baseY = a.y0 + a.height;
  a.ctx.fillArea(pts.xs, pts.ys, pts.count, baseY, {
    type: 'linear',
    y0: Math.min(minY, baseY - 1),
    y1: baseY,
    stops: [
      [0, col.areaTop],
      [1, col.areaBottom],
    ],
  });
  a.ctx.polyline(pts.xs, pts.ys, pts.count, { color: col.line, width: a.series.options.lineWidth });
}

function paintBaseline(a: PaintArgs): void {
  const { ctx, theme, series } = a;
  const col = series.colors(theme);
  buildLinePoints(a);
  if (pts.count === 0) return;
  const base = series.options.baseValue ?? series.firstValueFrom(a.visibleFrom, a.to);
  if (!Number.isFinite(base)) return;
  const yb = Math.min(a.y0 + a.height, Math.max(a.y0, a.y0 + a.ps.priceToY(base)));
  const lw = series.options.lineWidth;
  ctx.save();
  ctx.clip(a.x0, a.y0, a.width, yb - a.y0);
  ctx.fillArea(pts.xs, pts.ys, pts.count, yb, series.options.areaTopColor ?? theme.baselineTopFill);
  ctx.polyline(pts.xs, pts.ys, pts.count, { color: col.up, width: lw });
  ctx.restore();
  ctx.save();
  ctx.clip(a.x0, yb, a.width, a.y0 + a.height - yb);
  ctx.fillArea(pts.xs, pts.ys, pts.count, yb, series.options.areaBottomColor ?? theme.baselineBottomFill);
  ctx.polyline(pts.xs, pts.ys, pts.count, { color: col.down, width: lw });
  ctx.restore();
  ctx.hLine(yb, a.x0, a.x0 + a.width, { color: theme.axisBorder, dash: [3, 3] });
}

function paintColumns(a: PaintArgs, volume: boolean): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const dpr = ctx.pixelRatio;
  const st = series.store;
  const oy = a.y0;
  const sd = ts.barSpacing * dpr;
  const upColor = volume ? (series.options.upColor ?? theme.volumeUp) : (series.options.upColor ?? theme.up);
  const downColor = volume ? (series.options.downColor ?? theme.volumeDown) : (series.options.downColor ?? theme.down);
  const baseDev = Math.round((oy + (volume ? ps.priceToY(0) : a.height)) * dpr);
  const val = volume ? st.volume : st.close;
  clearAll();
  if (sd < LOD_SPACING_DEV) {
    let col = NaN;
    let best = -Infinity;
    let up = true;
    const flush = (): void => {
      if (!(best > -Infinity)) return;
      const y = Math.round((oy + ps.priceToY(best)) * dpr);
      const top = Math.min(y, baseDev);
      (up ? upA : downA).push(col, top, 1, Math.max(1, Math.abs(baseDev - y)));
    };
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j < 0) continue;
      const v = val[j]!;
      if (!Number.isFinite(v)) continue;
      const c = Math.floor((a.x0 + ts.indexToX(i)) * dpr);
      if (c !== col) {
        if (!Number.isNaN(col)) flush();
        col = c;
        best = -Infinity;
      }
      if (v > best) {
        best = v;
        up = volume ? st.close[j]! >= st.open[j]! : j === 0 || st.close[j]! >= st.close[j - 1]!;
      }
    }
    if (!Number.isNaN(col)) flush();
  } else {
    const { bodyW } = bodyGeometry(sd, dpr);
    const half = Math.floor(bodyW / 2);
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j < 0) continue;
      const v = val[j]!;
      if (!Number.isFinite(v)) continue;
      const cx = Math.round((a.x0 + ts.indexToX(i)) * dpr);
      const y = Math.round((oy + ps.priceToY(v)) * dpr);
      const up = volume ? st.close[j]! >= st.open[j]! : j === 0 || st.close[j]! >= st.close[j - 1]!;
      const top = Math.min(y, baseDev);
      (up ? upA : downA).push(cx - half, top, bodyW, Math.max(1, Math.abs(baseDev - y)));
    }
  }
  ctx.fillRects(upA, upColor);
  ctx.fillRects(downA, downColor);
}

export const PAINTERS: Record<SeriesType, SeriesPainter> = {
  candles: paintCandles,
  'hollow-candles': paintCandles,
  bars: (a) => paintBars(a, true),
  'high-low': (a) => paintBars(a, false),
  line: paintLine,
  'line-markers': paintLine,
  'step-line': paintLine,
  area: paintArea,
  baseline: paintBaseline,
  columns: (a) => paintColumns(a, false),
  volume: (a) => paintColumns(a, true),
};
