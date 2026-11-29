import type { BarStore } from '../model/bar-store';
import { bucketSize } from '../model/decimation';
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

/** Aggregated values of one decimation bucket, in device-pixel geometry. */
interface BucketStat {
  /** Left device-pixel column and width (buckets tile without gaps). */
  xL: number;
  w: number;
  open: number;
  high: number;
  low: number;
  close: number;
  /** Source value of the first bar, min/max of the source value, and their order. */
  first: number;
  min: number;
  max: number;
  minFirst: boolean;
  /** Source value of the last bar. */
  last: number;
  maxVolume: number;
  volumeUp: boolean;
  /** Direction of the max-value bar vs its previous close. */
  maxUp: boolean;
}

const stat: BucketStat = {
  xL: 0,
  w: 1,
  open: 0,
  high: 0,
  low: 0,
  close: 0,
  first: 0,
  min: 0,
  max: 0,
  minFirst: true,
  last: 0,
  maxVolume: 0,
  volumeUp: true,
  maxUp: true,
};

/**
 * Visit decimation buckets for dense data. Buckets are aligned to bar indices
 * (not pixels), so panning does not reshuffle bars between columns (no shimmer).
 * Identity-aligned close-sourced series read from the per-zoom-level cache.
 */
function eachBucket(a: PaintArgs, cb: (s: BucketStat) => void): void {
  const { ts, series, from, to } = a;
  const dpr = a.ctx.pixelRatio;
  const sp = ts.barSpacing;
  const k = bucketSize(sp * dpr);
  const ox = a.x0;
  const bFrom = Math.floor(from / k);
  const bTo = Math.floor(to / k);
  const geometry = (b: number): void => {
    const i0 = b * k;
    const xL = Math.floor((ox + ts.indexToX(i0) - sp / 2) * dpr);
    const xR = Math.floor((ox + ts.indexToX(i0 + k - 1) + sp / 2) * dpr);
    stat.xL = xL;
    stat.w = Math.max(1, xR - xL);
  };
  if (series.map === null && series.options.source === 'close') {
    const B = series.decimator().get(k, to);
    const last = Math.min(bTo, B.n - 1);
    for (let b = bFrom; b <= last; b++) {
      geometry(b);
      stat.open = B.open[b]!;
      stat.high = B.high[b]!;
      stat.low = B.low[b]!;
      stat.close = B.close[b]!;
      stat.first = B.firstClose[b]!;
      stat.min = B.minClose[b]!;
      stat.max = B.maxClose[b]!;
      stat.minFirst = B.minFirst[b] === 1;
      stat.last = stat.close;
      stat.maxVolume = B.maxVolume[b]!;
      stat.volumeUp = B.volumeUp[b] === 1;
      stat.maxUp = B.closeUp[b] === 1;
      cb(stat);
    }
    return;
  }
  // Uncached path (time-aligned overlays, non-close sources).
  const st = series.store;
  const src = series.options.source;
  for (let b = bFrom; b <= bTo; b++) {
    const i0 = Math.max(from, b * k);
    const i1 = Math.min(to, b * k + k - 1);
    let any = false;
    let iMin = 0;
    let iMax = 0;
    for (let i = i0; i <= i1; i++) {
      const j = series.indexFor(i);
      if (j < 0) continue;
      const v = sourceValue(st, j, src);
      const up = st.close[j]! >= st.open[j]!;
      const vol = st.volume[j]!;
      if (!any) {
        any = true;
        stat.open = st.open[j]!;
        stat.high = st.high[j]!;
        stat.low = st.low[j]!;
        stat.first = stat.min = stat.max = v;
        iMin = iMax = i;
        stat.maxVolume = vol;
        stat.volumeUp = up;
        stat.maxUp = j === 0 || st.close[j]! >= st.close[j - 1]!;
      } else {
        if (st.high[j]! > stat.high) stat.high = st.high[j]!;
        if (st.low[j]! < stat.low) stat.low = st.low[j]!;
        if (v < stat.min) {
          stat.min = v;
          iMin = i;
        }
        if (v > stat.max) {
          stat.max = v;
          iMax = i;
          stat.maxUp = j === 0 || st.close[j]! >= st.close[j - 1]!;
        }
        if (vol > stat.maxVolume) {
          stat.maxVolume = vol;
          stat.volumeUp = up;
        }
      }
      stat.close = st.close[j]!;
      stat.last = v;
    }
    if (!any) continue;
    stat.minFirst = iMin <= iMax;
    geometry(b);
    cb(stat);
  }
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
    eachBucket(a, (b) => {
      const y1 = (oy + ps.priceToY(b.high)) * dpr;
      const y2 = (oy + ps.priceToY(b.low)) * dpr;
      const top = Math.round(Math.min(y1, y2));
      const bot = Math.round(Math.max(y1, y2));
      (b.close >= b.open ? upA : downA).push(b.xL, top, b.w, Math.max(1, bot - top));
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
  // Volume candles: body width scales with volume relative to the visible maximum.
  const byVolume = series.type === 'volume-candles';
  let maxVol = 0;
  if (byVolume) {
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j >= 0 && st.volume[j]! > maxVol) maxVol = st.volume[j]!;
    }
  }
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
    if (byVolume && maxVol > 0) {
      const v = st.volume[j]!;
      const w = Math.max(wickW, Math.round(Math.min(sd - 1, sd * 0.95) * (0.2 + (0.8 * (Number.isFinite(v) ? v : 0)) / maxVol)));
      (up ? upB : downB).push(cx - Math.floor(w / 2), bTop, w, bBot - bTop);
    } else {
      (up ? upB : downB).push(cx - halfBody, bTop, bodyW, bBot - bTop);
    }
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
    eachBucket(a, (b) => {
      const y1 = (oy + ps.priceToY(b.high)) * dpr;
      const y2 = (oy + ps.priceToY(b.low)) * dpr;
      const top = Math.round(Math.min(y1, y2));
      (b.close >= b.open ? upA : downA).push(b.xL, top, b.w, Math.max(1, Math.round(Math.max(y1, y2)) - top));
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
  const breaks = series.type === 'line';
  if (sd >= 2) {
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j < 0) continue;
      const v = sourceValue(st, j, src);
      if (!Number.isFinite(v)) {
        if (breaks && pts.count > 0 && !Number.isNaN(pts.xs[pts.count - 1]!)) pts.push(NaN, NaN);
        continue;
      }
      pts.push(ox + ts.indexToX(i), oy + ps.priceToY(v));
    }
    return;
  }
  // M4 per bucket: first, min, max, last in occurrence order.
  eachBucket(a, (b) => {
    const x = (b.xL + b.w / 2) / dpr;
    pts.push(x, oy + ps.priceToY(b.first));
    if (b.minFirst) {
      pts.push(x, oy + ps.priceToY(b.min));
      pts.push(x, oy + ps.priceToY(b.max));
    } else {
      pts.push(x, oy + ps.priceToY(b.max));
      pts.push(x, oy + ps.priceToY(b.min));
    }
    pts.push(x, oy + ps.priceToY(b.last));
  });
}

function paintLine(a: PaintArgs): void {
  // Width 0: keep scaling and the axis label but draw nothing (e.g. plots painted per bar elsewhere).
  if (a.series.options.lineWidth <= 0) return;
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
  // Columns grow from the scale's low end: the pane bottom, or the top when the scale is inverted.
  const baseDev = Math.round((oy + (volume ? ps.priceToY(0) : ps.options.inverted ? 0 : a.height)) * dpr);
  const val = volume ? st.volume : st.close;
  clearAll();
  if (sd < LOD_SPACING_DEV) {
    eachBucket(a, (b) => {
      const v = volume ? b.maxVolume : b.max;
      if (!Number.isFinite(v)) return;
      const y = Math.round((oy + ps.priceToY(v)) * dpr);
      const up = volume ? b.volumeUp : b.maxUp;
      (up ? upA : downA).push(b.xL, Math.min(y, baseDev), b.w, Math.max(1, Math.abs(baseDev - y)));
    });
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

/** Histogram: columns from zero, up colour for values >= 0. Dense views keep the largest |v| per device column. */
function paintHistogram(a: PaintArgs): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const dpr = ctx.pixelRatio;
  const st = series.store;
  const oy = a.y0;
  const sd = ts.barSpacing * dpr;
  const base = Math.round((oy + Math.max(0, Math.min(a.height, ps.priceToY(0)))) * dpr);
  const w = sd < LOD_SPACING_DEV ? 1 : bodyGeometry(sd, dpr).bodyW;
  const half = Math.floor(w / 2);
  clearAll();
  let col = NaN;
  let best = NaN;
  const flush = (): void => {
    if (!Number.isFinite(best)) return;
    const y = Math.round((oy + ps.priceToY(best)) * dpr);
    (best >= 0 ? upA : downA).push(col - half, Math.min(y, base), w, Math.max(1, Math.abs(base - y)));
  };
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const v = st.close[j]!;
    if (!Number.isFinite(v)) continue;
    const cx = Math.round((a.x0 + ts.indexToX(i)) * dpr);
    if (cx !== col) {
      flush();
      col = cx;
      best = v;
    } else if (Math.abs(v) > Math.abs(best)) best = v;
  }
  flush();
  ctx.fillRects(upA, series.options.upColor ?? theme.up);
  ctx.fillRects(downA, series.options.downColor ?? theme.down);
}

const ptsHigh = new PointBuffer();
const ptsLow = new PointBuffer();

/** HLC area: close line with fills from close up to high and down to low. */
function paintHlcArea(a: PaintArgs): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const st = series.store;
  const dpr = ctx.pixelRatio;
  const oy = a.y0;
  const col = series.colors(theme);
  pts.clear();
  ptsHigh.clear();
  ptsLow.clear();
  const push = (x: number, h: number, l: number, c: number): void => {
    pts.push(x, oy + ps.priceToY(c));
    ptsHigh.push(x, oy + ps.priceToY(h));
    ptsLow.push(x, oy + ps.priceToY(l));
  };
  if (ts.barSpacing * dpr >= 2) {
    for (let i = from; i <= to; i++) {
      const j = series.indexFor(i);
      if (j >= 0) push(a.x0 + ts.indexToX(i), st.high[j]!, st.low[j]!, st.close[j]!);
    }
  } else {
    eachBucket(a, (b) => push((b.xL + b.w / 2) / dpr, b.high, b.low, b.close));
  }
  if (pts.count === 0) return;
  ctx.fillBetween(pts.xs, ptsHigh.ys, pts.ys, pts.count, theme.baselineTopFill);
  ctx.fillBetween(pts.xs, pts.ys, ptsLow.ys, pts.count, theme.baselineBottomFill);
  ctx.polyline(pts.xs, ptsHigh.ys, pts.count, { color: col.up, width: 1 });
  ctx.polyline(pts.xs, ptsLow.ys, pts.count, { color: col.down, width: 1 });
  ctx.polyline(pts.xs, pts.ys, pts.count, { color: col.line, width: series.options.lineWidth });
}

/**
 * Kagi: vertical segments joined by horizontal connectors. The line turns
 * thick (yang, up colour) when it rises above the previous shoulder and thin
 * (yin, down colour) when it falls below the previous waist.
 */
function paintKagi(a: PaintArgs): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const st = series.store;
  const col = series.colors(theme);
  const oy = a.y0;
  const thick = Math.max(2, series.options.lineWidth + 1);
  const thin = 1.25;
  let yang = st.length > 0 && st.close[0]! >= st.open[0]!;
  let shoulder = -Infinity;
  let waist = Infinity;
  const seg = (x1: number, p1: number, x2: number, p2: number, isYang: boolean): void => {
    ctx.line(x1, oy + ps.priceToY(p1), x2, oy + ps.priceToY(p2), { color: isYang ? col.up : col.down, width: isYang ? thick : thin });
  };
  let prevX = NaN;
  for (let j = 0; j <= Math.min(to, st.length - 1); j++) {
    const o = st.open[j]!;
    const c = st.close[j]!;
    const visible = j >= from - 1;
    const x = a.x0 + ts.indexToX(j);
    if (visible && !Number.isNaN(prevX)) seg(prevX, o, x, o, yang);
    if (c >= o) {
      if (!yang && c > shoulder) {
        if (visible) {
          seg(x, o, x, shoulder, false);
          seg(x, shoulder, x, c, true);
        }
        yang = true;
      } else if (visible) seg(x, o, x, c, yang);
      shoulder = c;
    } else {
      if (yang && c < waist) {
        if (visible) {
          seg(x, o, x, waist, true);
          seg(x, waist, x, c, false);
        }
        yang = false;
      } else if (visible) seg(x, o, x, c, yang);
      waist = c;
    }
    prevX = x;
  }
}

/** Point & figure: columns of X (rising) and O (falling) boxes. */
function paintPnf(a: PaintArgs): void {
  const { ctx, ts, ps, series, from, to, theme } = a;
  const st = series.store;
  const col = series.colors(theme);
  const oy = a.y0;
  const box = series.options.boxSize ?? 0;
  const half = Math.max(1, Math.min(ts.barSpacing * 0.42, 14));
  for (let i = from; i <= to; i++) {
    const j = series.indexFor(i);
    if (j < 0) continue;
    const up = st.close[j]! >= st.open[j]!;
    const color = up ? col.up : col.down;
    const x = a.x0 + ts.indexToX(i);
    const lo = st.low[j]!;
    const hi = st.high[j]!;
    const boxes = box > 0 ? Math.max(1, Math.round((hi - lo) / box)) : 1;
    const boxPx = Math.abs(ps.priceToY(lo) - ps.priceToY(lo + (box || hi - lo)));
    if (box <= 0 || boxPx < 4 || half < 2.5) {
      const y1 = oy + ps.priceToY(hi);
      const y2 = oy + ps.priceToY(lo);
      ctx.fillRect(x - half, Math.min(y1, y2), half * 2, Math.max(1, Math.abs(y2 - y1)), color);
      continue;
    }
    const r = Math.min(half, boxPx / 2) * 0.8;
    for (let k = 0; k < boxes; k++) {
      const yc = oy + ps.priceToY(lo + (k + 0.5) * box);
      if (up) {
        ctx.line(x - r, yc - r, x + r, yc + r, { color, width: 1.5 });
        ctx.line(x - r, yc + r, x + r, yc - r, { color, width: 1.5 });
      } else {
        ctx.circles([x], [yc], 1, r, 'rgba(0,0,0,0)', { color, width: 1.5 });
      }
    }
  }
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
  'volume-candles': paintCandles,
  'hlc-area': paintHlcArea,
  kagi: paintKagi,
  pnf: paintPnf,
  histogram: paintHistogram,
};
