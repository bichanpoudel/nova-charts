/**
 * Validation for data that crosses a trust boundary: imported layout files, layouts
 * read back from storage (which other code or extensions may have written), and URL
 * parameters. Everything is type-checked, clamped in size and rebuilt from scratch,
 * so unknown fields and oversized payloads never reach the store.
 */
import { CHART_STYLES, parseInterval, type ChartStyle, type PriceScaleMode } from '@nova-charts/core';
import type { Drawing } from '@nova-charts/drawings';
import type { IndicatorInstance } from '@nova-charts/indicators';
import type { ChartSlot, GridId, LayoutDoc } from './types';

const LIMITS = {
  name: 120,
  charts: 16,
  compare: 10,
  indicators: 60,
  scriptBytes: 100_000,
  drawingsPerSymbol: 2_000,
  symbols: 200,
  text: 5_000,
  points: 500,
  imageBytes: 2_000_000,
};

const SYMBOL = /^[A-Za-z0-9_.:\-/^!&=+ ]{1,64}$/;
const GRIDS = new Set(['1', '2h', '2v', '3', '4', '6', '8', '16']);
const MODES = new Set<PriceScaleMode>(['normal', 'log', 'percent', 'indexed']);
const STYLES = new Set<string>(CHART_STYLES.map((s) => s.id));

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const str = (v: unknown, max: number, fallback = ''): string => (typeof v === 'string' ? v.slice(0, max) : fallback);
const num = (v: unknown, fallback = 0): number => (typeof v === 'number' && Number.isFinite(v) ? v : fallback);
const bool = (v: unknown, fallback = false): boolean => (typeof v === 'boolean' ? v : fallback);

export function isSafeSymbol(s: unknown): s is string {
  return typeof s === 'string' && SYMBOL.test(s);
}

export function isValidInterval(s: unknown): s is string {
  if (typeof s !== 'string' || s.length > 8) return false;
  try {
    parseInterval(s);
    return true;
  } catch {
    return false;
  }
}

/** Only inline raster images: no remote URLs (tracking, mixed content, tainted snapshots). */
export function safeImageSrc(v: unknown): string {
  return typeof v === 'string' && v.length <= LIMITS.imageBytes && /^data:image\/(png|jpe?g|gif|webp);base64,[A-Za-z0-9+/=\s]+$/.test(v) ? v : '';
}

/** CSS colour strings only (hex, rgb[a], hsl[a], named). */
export function safeColor(v: unknown): string | null {
  return typeof v === 'string' && v.length <= 64 && /^(#[0-9a-fA-F]{3,8}|(rgb|hsl)a?\([\d\s.,%/-]+\)|[a-zA-Z]{3,20})$/.test(v) ? v : null;
}

function sanitizeIndicator(v: unknown): IndicatorInstance | null {
  if (!isObj(v) || typeof v.type !== 'string' || typeof v.id !== 'string') return null;
  const inputs: IndicatorInstance['inputs'] = {};
  if (isObj(v.inputs)) {
    for (const [k, x] of Object.entries(v.inputs).slice(0, 40)) {
      if (typeof x === 'number' ? Number.isFinite(x) : typeof x === 'boolean' || (typeof x === 'string' && x.length <= 200)) inputs[k.slice(0, 40)] = x as number | string | boolean;
    }
  }
  const out: IndicatorInstance = { id: str(v.id, 40), type: str(v.type, 80), inputs };
  if (v.hidden === true) out.hidden = true;
  if (isObj(v.colors)) {
    const colors: Record<string, string> = {};
    for (const [k, c] of Object.entries(v.colors).slice(0, 40)) {
      const sc = safeColor(c);
      if (sc) colors[k.slice(0, 40)] = sc;
    }
    out.colors = colors;
  }
  if (isObj(v.widths)) {
    const widths: Record<string, number> = {};
    for (const [k, w] of Object.entries(v.widths).slice(0, 40)) if (typeof w === 'number' && w >= 0.5 && w <= 8) widths[k.slice(0, 40)] = w;
    out.widths = widths;
  }
  if (isObj(v.plotHidden)) {
    const ph: Record<string, boolean> = {};
    for (const [k, h] of Object.entries(v.plotHidden).slice(0, 40)) if (h === true) ph[k.slice(0, 40)] = true;
    out.plotHidden = ph;
  }
  if (typeof v.source === 'string' && v.source.length <= LIMITS.scriptBytes) out.source = v.source;
  return out;
}

function sanitizeChart(v: unknown, i: number): ChartSlot | null {
  if (!isObj(v) || !isSafeSymbol(v.symbol) || !isValidInterval(v.interval)) return null;
  const style = (STYLES.has(String(v.style)) ? v.style : 'candles') as ChartStyle;
  const slot: ChartSlot = {
    id: str(v.id, 40, `c${i}`) || `c${i}`,
    symbol: v.symbol,
    interval: v.interval,
    style,
    scaleMode: MODES.has(v.scaleMode as PriceScaleMode) ? (v.scaleMode as PriceScaleMode) : 'normal',
    inverted: bool(v.inverted),
    lockRatio: bool(v.lockRatio),
    extendedHours: bool(v.extendedHours),
    compare: Array.isArray(v.compare) ? v.compare.filter(isSafeSymbol).slice(0, LIMITS.compare) : [],
  };
  if (Array.isArray(v.indicators)) slot.indicators = v.indicators.slice(0, LIMITS.indicators).map(sanitizeIndicator).filter((x): x is IndicatorInstance => x !== null);
  return slot;
}

function sanitizeDrawing(v: unknown): Drawing | null {
  if (!isObj(v) || typeof v.type !== 'string' || !Array.isArray(v.points)) return null;
  const points = v.points
    .slice(0, LIMITS.points)
    .filter(isObj)
    .map((p) => ({ time: num(p.time, NaN), price: num(p.price, NaN) }))
    .filter((p) => Number.isFinite(p.time) && Number.isFinite(p.price));
  const params: Drawing['params'] = {};
  if (isObj(v.params)) {
    for (const [k, x] of Object.entries(v.params).slice(0, 60)) {
      if (k === 'image' || k === 'src') params[k] = safeImageSrc(x);
      else if (typeof x === 'number' ? Number.isFinite(x) : typeof x === 'boolean' || typeof x === 'string') params[k.slice(0, 40)] = typeof x === 'string' ? x.slice(0, LIMITS.text) : (x as number | boolean);
    }
  }
  const st = isObj(v.style) ? v.style : {};
  const style = { ...st, text: str(st.text, LIMITS.text) } as Drawing['style'];
  for (const k of ['color', 'textColor'] as const) if (st[k] !== undefined && !safeColor(st[k])) delete (style as unknown as Record<string, unknown>)[k];
  if (st.fill !== undefined && st.fill !== null && !safeColor(st.fill)) style.fill = null;
  return {
    id: str(v.id, 40),
    type: str(v.type, 60),
    points,
    style,
    params,
    locked: bool(v.locked),
    hidden: bool(v.hidden),
    z: num(v.z),
    paneIndex: Math.max(0, Math.min(20, Math.round(num(v.paneIndex)))),
    createdAt: num(v.createdAt, Date.now()),
    ...(typeof v.name === 'string' ? { name: v.name.slice(0, LIMITS.name) } : {}),
    ...(typeof v.group === 'string' ? { group: v.group.slice(0, 40) } : {}),
    ...(Array.isArray(v.visibleOn) ? { visibleOn: v.visibleOn.filter((x): x is NonNullable<Drawing['visibleOn']>[number] => typeof x === 'string').slice(0, 7) } : {}),
  };
}

/** Rebuild a layout from untrusted JSON. Throws with a readable message when it is not a layout. */
export function sanitizeLayout(input: unknown): LayoutDoc {
  if (!isObj(input) || input.version !== 1 || !Array.isArray(input.charts)) throw new Error('This is not a layout file (version 1).');
  const charts = input.charts.slice(0, LIMITS.charts).map(sanitizeChart).filter((c): c is ChartSlot => c !== null);
  if (charts.length === 0) throw new Error('The layout has no valid charts.');
  const grid = typeof input.grid === 'string' && (GRIDS.has(input.grid) || /^custom:[1-4]x[1-4]$/.test(input.grid)) ? (input.grid as GridId) : '1';
  const doc: LayoutDoc = {
    version: 1,
    id: str(input.id, 40, 'imported') || 'imported',
    name: str(input.name, LIMITS.name, 'Imported layout').trim() || 'Imported layout',
    grid,
    charts,
    active: Math.max(0, Math.min(charts.length - 1, Math.round(num(input.active)))),
    favorite: bool(input.favorite),
    updatedAt: num(input.updatedAt, Date.now()),
  };
  if (typeof input.thumbnail === 'string' && safeImageSrc(input.thumbnail)) doc.thumbnail = input.thumbnail;
  if (isObj(input.drawings)) {
    const drawings: Record<string, Drawing[]> = {};
    for (const [sym, list] of Object.entries(input.drawings).slice(0, LIMITS.symbols)) {
      if (!isSafeSymbol(sym) || !Array.isArray(list)) continue;
      drawings[sym] = list.slice(0, LIMITS.drawingsPerSymbol).map(sanitizeDrawing).filter((d): d is Drawing => d !== null);
    }
    doc.drawings = drawings;
  }
  return doc;
}
