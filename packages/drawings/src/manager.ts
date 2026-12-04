import { Emitter, formatPrice, parseInterval, type Chart, type ChartInputHandler, type ChartPointer, type DrawContext } from '@nova-charts/core';
import { constrainAngle, dist, hitShapes, renderShapes, shapesBounds, type RenderDefaults } from './geometry';
import { getTool } from './registry';
import { DEFAULT_STYLE, type Anchor, type BarData, type Drawing, type IntervalUnitKey, type P, type Shape, type ToolContext, type ToolDefinition, type ToolHandle } from './types';

export type MagnetMode = 'off' | 'weak' | 'strong';
export type CursorMode = 'cross' | 'dot' | 'arrow' | 'laser' | 'eraser';

export interface DrawingEvents {
  /** A committed change (create, edit, move, delete…). Not fired during drags. */
  change: { drawings: Drawing[]; reason: string };
  selectionChange: { ids: string[] };
  toolChange: { tool: string | null; /** A one-shot action from the rail is armed (measure, zoom box). */ oneShot: 'measure' | 'zoom' | null };
  /** The user asked to edit a drawing's text (double-click / just created). */
  editText: { id: string };
  /** The user asked for a drawing's settings (double-click on a non-text drawing). */
  openSettings: { id: string };
  /** Something on screen moved (repaint): floating toolbars reposition. */
  view: Record<string, never>;
  /** Shift-drag quick measure / measure tool result. */
  measure: { a: Anchor; b: Anchor } | null;
}

export interface DrawingManagerOptions {
  /** Keep an internal undo stack (standalone use). Hosts with their own history leave this off. */
  history?: boolean;
  magnet?: MagnetMode;
}

let idSeq = 0;
export const newDrawingId = (): string => `d${Date.now().toString(36)}${(idSeq++).toString(36)}`;

/** Shared clipboard so drawings can be copied between charts. */
let clipboard: Drawing[] = [];

const HANDLE_R = 5.5;
const HANDLE_HIT = 11;
const SLOP = 4;
const WEAK_MAGNET_PX = 14;

type DragState =
  | { kind: 'move'; start: P; orig: Map<string, Anchor[]>; moved: boolean }
  | { kind: 'handle'; id: string; index: number; orig: Anchor[]; moved: boolean; cursor?: string }
  | { kind: 'box'; start: P; cur: P }
  | { kind: 'measure'; a: Anchor; b: Anchor }
  | { kind: 'zoom'; a: P; b: P }
  | { kind: 'laser' };

interface Creating {
  tool: ToolDefinition;
  d: Drawing;
  placed: number;
  downAt: P;
  moved: boolean;
  /** Placing by click-click (true) or by dragging (false, while the button is held). */
  clickMode: boolean;
}

function unitKey(interval: string): IntervalUnitKey {
  const u = parseInterval(interval).unit;
  return ({ T: 'ticks', s: 'seconds', m: 'minutes', h: 'hours', D: 'days', W: 'weeks', M: 'months' } as const)[u];
}

/**
 * Drawing framework controller for one chart: input state machine, rendering,
 * selection, editing operations and serialisation.
 */
export class DrawingManager {
  readonly chart: Chart;
  private readonly emitter = new Emitter<DrawingEvents>();
  private drawings: Drawing[] = [];
  private selection: string[] = [];
  private tool: string | null = null;
  private cursor: CursorMode = 'cross';
  private creating: Creating | null = null;
  private drag: DragState | null = null;
  private hover: { id: string; handle: number } | null = null;
  private measureResult: { a: Anchor; b: Anchor } | null = null;
  private zoomTool = false;
  private measureTool = false;
  private laser: Array<{ p: P; t: number }> = [];
  private laserRaf = 0;
  private shapeCache = new Map<string, Shape[]>();
  private readonly cursorCache = new Map<string, string>();
  private lastCtx: DrawContext | null = null;
  private past: Drawing[][] = [];
  private future: Drawing[][] = [];
  private readonly disposeRenderer: () => void;
  magnet: MagnetMode;
  stayInDrawingMode = false;
  lockAll = false;
  hideAll = false;
  interval = '1h';
  private readonly history: boolean;
  private readonly toolDefaults = new Map<string, { style?: Partial<Drawing['style']>; params?: Drawing['params'] }>();

  constructor(chart: Chart, options: DrawingManagerOptions = {}) {
    this.chart = chart;
    this.magnet = options.magnet ?? 'off';
    this.history = options.history ?? false;
    this.disposeRenderer = chart.addLayerRenderer((ctx) => this.render(ctx));
    chart.setInputHandler(this.handler);
  }

  destroy(): void {
    cancelAnimationFrame(this.laserRaf);
    this.disposeRenderer();
    if (this.chart.inputHandler() === this.handler) this.chart.setInputHandler(null);
    this.emitter.clear();
  }

  on<K extends keyof DrawingEvents>(e: K, h: (p: DrawingEvents[K]) => void): () => void {
    return this.emitter.on(e, h);
  }

  // ==================================================================
  // State
  // ==================================================================

  getDrawings(): Drawing[] {
    return this.drawings;
  }

  /** Replace drawings from an external source (store, file). Does not emit `change`. */
  setDrawings(list: Drawing[]): void {
    this.drawings = list.map((d) => ({ ...d, points: d.points.map((p) => ({ ...p })) }));
    const ids = new Set(this.drawings.map((d) => d.id));
    const sel = this.selection.filter((id) => ids.has(id));
    if (sel.length !== this.selection.length) this.setSelection(sel);
    this.redraw();
  }

  getSelection(): string[] {
    return this.selection;
  }

  selectedDrawings(): Drawing[] {
    return this.drawings.filter((d) => this.selection.includes(d.id));
  }

  setSelection(ids: string[]): void {
    this.selection = ids;
    this.emitter.emit('selectionChange', { ids });
    this.redraw();
  }

  getActiveTool(): string | null {
    return this.tool;
  }

  setTool(type: string | null): void {
    this.creating = null;
    this.zoomTool = false;
    this.measureTool = false;
    const def = type ? getTool(type) : undefined;
    if (def?.mode) {
      this.cursor = def.mode === 'cursor' ? 'cross' : def.mode;
      this.tool = null;
    } else {
      this.tool = def ? type : null;
      if (!def) this.cursor = this.cursor === 'eraser' || this.cursor === 'laser' ? 'cross' : this.cursor;
    }
    this.emitter.emit('toolChange', { tool: this.tool, oneShot: this.getOneShot() });
    this.redraw();
  }

  /** Defaults applied to new drawings of a tool (templates, last-used style, picked emoji). */
  setToolDefaults(type: string, defaults: { style?: Partial<Drawing['style']>; params?: Drawing['params'] }): void {
    const cur = this.toolDefaults.get(type) ?? {};
    this.toolDefaults.set(type, { style: { ...cur.style, ...defaults.style }, params: { ...cur.params, ...defaults.params } });
  }

  getCursorMode(): CursorMode {
    return this.cursor;
  }

  getOneShot(): 'measure' | 'zoom' | null {
    return this.zoomTool ? 'zoom' : this.measureTool ? 'measure' : null;
  }

  /** One-shot tools from the action column. Calling again while armed cancels. */
  startZoomBox(): void {
    const was = this.zoomTool;
    this.setTool(null);
    if (was) return;
    this.zoomTool = true;
    this.emitter.emit('toolChange', { tool: null, oneShot: 'zoom' });
    this.redraw();
  }

  startMeasure(): void {
    const was = this.measureTool;
    this.setTool(null);
    if (was) return;
    this.measureTool = true;
    this.emitter.emit('toolChange', { tool: null, oneShot: 'measure' });
    this.redraw();
  }

  setInterval(interval: string): void {
    this.interval = interval;
    this.redraw();
  }

  // ==================================================================
  // Editing operations (all commit)
  // ==================================================================

  private snapshot(): void {
    if (!this.history) return;
    this.past.push(this.drawings.map((d) => structuredClone(d)));
    if (this.past.length > 200) this.past.shift();
    this.future = [];
  }

  private commit(reason: string): void {
    this.shapeCache.clear();
    this.emitter.emit('change', { drawings: this.drawings, reason });
    this.redraw();
  }

  canUndo(): boolean {
    return this.past.length > 0;
  }

  undo(): void {
    const prev = this.past.pop();
    if (!prev) return;
    this.future.push(this.drawings);
    this.drawings = prev;
    this.commit('undo');
  }

  redo(): void {
    const next = this.future.pop();
    if (!next) return;
    this.past.push(this.drawings);
    this.drawings = next;
    this.commit('redo');
  }

  add(list: Drawing[], select = true): void {
    if (list.length === 0) return;
    this.snapshot();
    let z = this.maxZ();
    for (const d of list) this.drawings.push({ ...d, z: ++z });
    if (select) this.setSelection(list.map((d) => d.id));
    this.commit('add');
  }

  /** Patch drawings by id. */
  update(ids: string[], patch: (d: Drawing) => Drawing, reason = 'edit'): void {
    if (ids.length === 0) return;
    this.snapshot();
    this.drawings = this.drawings.map((d) => (ids.includes(d.id) ? patch(d) : d));
    this.commit(reason);
  }

  remove(ids: string[]): void {
    const victims = this.drawings.filter((d) => ids.includes(d.id) && !d.locked);
    if (victims.length === 0) return;
    this.snapshot();
    const gone = new Set(victims.map((d) => d.id));
    this.drawings = this.drawings.filter((d) => !gone.has(d.id));
    this.setSelection(this.selection.filter((id) => !gone.has(id)));
    this.commit('remove');
  }

  /** Remove every drawing (including locked ones). Returns how many were removed. */
  removeAll(): number {
    const n = this.drawings.length;
    if (n === 0) return 0;
    this.snapshot();
    this.drawings = [];
    this.setSelection([]);
    this.commit('remove-all');
    return n;
  }

  private maxZ(): number {
    return this.drawings.reduce((m, d) => Math.max(m, d.z), 0);
  }

  private minZ(): number {
    return this.drawings.reduce((m, d) => Math.min(m, d.z), 0);
  }

  bringToFront(ids = this.selection): void {
    let z = this.maxZ();
    this.update(ids, (d) => ({ ...d, z: ++z }), 'z-order');
  }

  sendToBack(ids = this.selection): void {
    let z = this.minZ();
    this.update(ids, (d) => ({ ...d, z: --z }), 'z-order');
  }

  /** Move one step forward/backward in the stacking order. */
  shiftZ(ids: string[], dir: 1 | -1): void {
    const sorted = [...this.drawings].sort((a, b) => a.z - b.z);
    for (const id of dir === 1 ? [...ids].reverse() : ids) {
      const i = sorted.findIndex((d) => d.id === id);
      const j = i + dir;
      if (i < 0 || j < 0 || j >= sorted.length) continue;
      [sorted[i], sorted[j]] = [sorted[j]!, sorted[i]!];
    }
    const zOf = new Map(sorted.map((d, i) => [d.id, i + 1]));
    this.update(
      this.drawings.map((d) => d.id),
      (d) => ({ ...d, z: zOf.get(d.id) ?? d.z }),
      'z-order',
    );
  }

  group(ids = this.selection): string | null {
    if (ids.length < 2) return null;
    const g = `g${Date.now().toString(36)}`;
    this.update(ids, (d) => ({ ...d, group: g }), 'group');
    return g;
  }

  ungroup(ids = this.selection): void {
    this.update(ids, (d) => {
      const { group: _g, ...rest } = d;
      return rest;
    }, 'ungroup');
  }

  setLocked(ids: string[], locked: boolean): void {
    this.update(ids, (d) => ({ ...d, locked }), locked ? 'lock' : 'unlock');
  }

  setHidden(ids: string[], hidden: boolean): void {
    this.update(ids, (d) => ({ ...d, hidden }), hidden ? 'hide' : 'show');
  }

  copy(ids = this.selection): number {
    clipboard = this.drawings.filter((d) => ids.includes(d.id)).map((d) => structuredClone(d));
    return clipboard.length;
  }

  /** Paste the clipboard, shifted by `barOffset` bars so copies don't sit exactly on top. */
  paste(barOffset = 5): void {
    if (clipboard.length === 0) return;
    const ts = this.chart.timeScale();
    const group = clipboard.some((d) => d.group) ? `g${Date.now().toString(36)}` : undefined;
    const copies = clipboard.map((d) => ({
      ...structuredClone(d),
      id: newDrawingId(),
      locked: false,
      createdAt: Date.now(),
      ...(d.group && group ? { group } : {}),
      points: d.points.map((p) => ({ price: p.price, time: ts.logicalToTime(ts.timeToLogical(p.time) + barOffset) })),
    }));
    this.add(copies);
  }

  duplicate(ids = this.selection): void {
    if (this.copy(ids) > 0) this.paste();
  }

  /** Versioned JSON. */
  serialize(): string {
    return JSON.stringify({ format: 'nova-drawings', version: 1, drawings: this.drawings });
  }

  static parse(json: string): Drawing[] {
    const o = JSON.parse(json) as { format?: string; version?: number; drawings?: Drawing[] };
    if (o.format !== 'nova-drawings' || o.version !== 1 || !Array.isArray(o.drawings)) throw new Error('Not a drawings file (version 1)');
    return o.drawings.map((d) => ({ ...d, style: { ...DEFAULT_STYLE, ...d.style }, params: d.params ?? {} }));
  }

  // ==================================================================
  // Coordinates
  // ==================================================================

  private paneRect(index: number): { x: number; y: number; w: number; h: number } {
    const r = this.chart.paneRect(index) ?? this.chart.paneRect(0);
    return r ? { x: r.x, y: r.y, w: r.width, h: r.height } : { x: 0, y: 0, w: 0, h: 0 };
  }

  toScreen(a: Anchor, paneIndex = 0): P {
    return { x: this.chart.timeToX(a.time), y: this.chart.priceToY(a.price, paneIndex) };
  }

  toAnchor(p: P, paneIndex = 0): Anchor {
    return { time: this.chart.xToTime(p.x), price: this.chart.yToPrice(p.y, paneIndex) };
  }

  /** Anchor for a pointer, with magnet snapping to the OHLC of the bar under it. */
  private snapped(p: P, e: { altKey: boolean }, paneIndex: number): Anchor {
    const plain = this.toAnchor(p, paneIndex);
    if (this.magnet === 'off' || e.altKey || paneIndex !== 0) return plain;
    const main = this.chart.mainSeries();
    if (!main || main.store.length === 0) return plain;
    const ts = this.chart.timeScale();
    const rect = this.paneRect(0);
    const idx = Math.round(ts.xToIndex(p.x - rect.x));
    const j = main.indexFor(Math.max(0, Math.min(main.store.length - 1, idx)));
    if (j < 0 || idx < 0 || idx >= main.store.length) return plain;
    const st = main.store;
    const values = main.isOhlc ? [st.open[j]!, st.high[j]!, st.low[j]!, st.close[j]!] : [st.close[j]!];
    let best = values[0]!;
    let bestD = Infinity;
    for (const v of values) {
      const d = Math.abs(this.chart.priceToY(v, 0) - p.y);
      if (d < bestD) {
        bestD = d;
        best = v;
      }
    }
    if (this.magnet === 'weak' && bestD > WEAK_MAGNET_PX) return plain;
    return { time: st.time[j]!, price: best };
  }

  private barData(): BarData {
    const main = this.chart.mainSeries();
    const st = main?.store ?? null;
    return {
      store: st,
      indexAtOrAfter: (t) => (st ? Math.min(st.length - 1, st.lowerBound(t)) : -1),
      indexAtOrBefore: (t) => (st ? Math.max(0, st.upperBound(t) - 1) : -1),
      intervalMs: this.chart.timeScale().intervalMs,
      precision: main?.precision ?? 2,
    };
  }

  private context(d: Drawing, creating: boolean): ToolContext {
    const pi = d.paneIndex;
    const precision = this.chart.mainSeries()?.precision ?? 2;
    return {
      d,
      pts: d.points.map((a) => this.toScreen(a, pi)),
      pane: this.paneRect(pi),
      chart: this.chart,
      theme: this.chart.getTheme(),
      data: this.barData(),
      selected: this.selection.includes(d.id),
      creating,
      toScreen: (a) => this.toScreen(a, pi),
      toAnchor: (p) => this.toAnchor(p, pi),
      formatPrice: (v) => formatPrice(v, precision),
    };
  }

  private visible(d: Drawing): boolean {
    if (d.hidden || this.hideAll) return false;
    if (d.visibleOn && !d.visibleOn.includes(unitKey(this.interval))) return false;
    return true;
  }

  private defaults(rect: { x: number; y: number; w: number; h: number }, d: Drawing, emphasis: boolean): RenderDefaults {
    const th = this.chart.getTheme();
    return {
      color: d.style.color,
      width: d.style.width,
      dash: d.style.dash,
      textColor: d.style.textColor || th.textStrong,
      fontFamily: th.fontFamily,
      fontSize: d.style.fontSize,
      bold: d.style.bold,
      italic: d.style.italic,
      rect,
      emphasis,
    };
  }

  private shapesFor(d: Drawing, creating = false): Shape[] {
    const def = getTool(d.type);
    if (!def) return [];
    try {
      return def.shapes(this.context(d, creating));
    } catch {
      return [];
    }
  }

  // ==================================================================
  // Hit testing
  // ==================================================================

  /** Topmost visible drawing at a chart-space point. */
  hitTest(x: number, y: number): string | null {
    const ctx = this.lastCtx;
    if (!ctx) return null;
    const sorted = this.drawings.filter((d) => this.visible(d)).sort((a, b) => b.z - a.z);
    for (const d of sorted) {
      const shapes = this.shapeCache.get(d.id) ?? this.shapesFor(d);
      if (hitShapes(ctx, shapes, { x, y }, this.defaults(this.paneRect(d.paneIndex), d, false))) return d.id;
    }
    return null;
  }

  /** Edit handles of a drawing: the tool's custom ones, or one per anchor. */
  private handlesOf(d: Drawing): Array<{ p: P; shape: 'circle' | 'square'; custom: ToolHandle | null }> {
    const def = getTool(d.type);
    if (def?.handles && d.points.length) return def.handles(d, (a) => this.toScreen(a, d.paneIndex)).map((h) => ({ p: h.p, shape: h.shape ?? 'circle', custom: h }));
    // Freehand strokes have hundreds of points: edit them by their two ends, which stretch the stroke.
    if (def?.points === 'free' && d.points.length >= 2) {
      return [0, d.points.length - 1].map((end) => {
        const p = this.toScreen(d.points[end]!, d.paneIndex);
        return { p, shape: 'circle' as const, custom: { p, drag: (orig: Anchor[], to: Anchor) => stretchStroke(orig, end, to) } };
      });
    }
    return d.points.map((a) => ({ p: this.toScreen(a, d.paneIndex), shape: 'circle' as const, custom: null }));
  }

  private hitHandle(p: P): { id: string; index: number } | null {
    for (const id of this.selection) {
      const d = this.drawings.find((x) => x.id === id);
      if (!d || !this.visible(d)) continue;
      const hs = this.handlesOf(d);
      for (let i = hs.length - 1; i >= 0; i--) {
        if (dist(hs[i]!.p, p) <= HANDLE_HIT) return { id, index: i };
      }
    }
    return null;
  }

  /**
   * Screen box of a drawing's main text (the text shape showing `style.text`), so an
   * in-place editor can sit exactly over it. Null when the drawing shows no text.
   */
  textBounds(id: string): { x: number; y: number; w: number; h: number } | null {
    const ctx = this.lastCtx;
    const d = this.drawings.find((x) => x.id === id);
    if (!ctx || !d || !this.visible(d)) return null;
    const texts = (this.shapeCache.get(id) ?? this.shapesFor(d)).filter((s): s is Extract<Shape, { k: 'text' }> => s.k === 'text');
    const main = texts.find((s) => s.text === d.style.text) ?? texts.find((s) => d.style.text !== '' && s.text.includes(d.style.text)) ?? texts[0];
    return main ? shapesBounds(ctx, [main], this.defaults(this.paneRect(d.paneIndex), d, false)) : null;
  }

  /** Bounding box of the selection on screen (for floating toolbars). */
  selectionBounds(): { x: number; y: number; w: number; h: number } | null {
    const ctx = this.lastCtx;
    if (!ctx || this.selection.length === 0) return null;
    let box: { x: number; y: number; w: number; h: number } | null = null;
    for (const d of this.selectedDrawings()) {
      if (!this.visible(d)) continue;
      const b = shapesBounds(ctx, this.shapeCache.get(d.id) ?? this.shapesFor(d), this.defaults(this.paneRect(d.paneIndex), d, false));
      const pts = d.points.map((a) => this.toScreen(a, d.paneIndex));
      const xs = [...pts.map((p) => p.x), ...(b ? [b.x, b.x + b.w] : [])];
      const ys = [...pts.map((p) => p.y), ...(b ? [b.y, b.y + b.h] : [])];
      const bb = { x: Math.min(...xs), y: Math.min(...ys), w: Math.max(...xs) - Math.min(...xs), h: Math.max(...ys) - Math.min(...ys) };
      box = box
        ? { x: Math.min(box.x, bb.x), y: Math.min(box.y, bb.y), w: Math.max(box.x + box.w, bb.x + bb.w) - Math.min(box.x, bb.x), h: Math.max(box.y + box.h, bb.y + bb.h) - Math.min(box.y, bb.y) }
        : bb;
    }
    return box;
  }

  // ==================================================================
  // Input
  // ==================================================================

  readonly handler: ChartInputHandler = {
    pointerDown: (e) => this.onDown(e),
    pointerMove: (e, captured) => this.onMove(e, captured),
    pointerUp: (e) => this.onUp(e),
    doubleClick: (e) => this.onDouble(e),
    keyDown: (e) => this.onKey(e),
    pointerLeave: () => {
      if (this.hover) {
        this.hover = null;
        this.redraw();
      }
    },
  };

  private newDrawing(def: ToolDefinition, a: Anchor, paneIndex: number): Drawing {
    const n = typeof def.points === 'number' ? def.points : 2;
    return {
      id: newDrawingId(),
      type: def.type,
      points: Array.from({ length: Math.max(1, n) }, () => ({ ...a })),
      style: {
        ...DEFAULT_STYLE,
        // New drawings take the theme's accent (so colour themes apply); tool defaults still win.
        color: this.chart.getTheme().line,
        ...(def.defaults ?? {}),
        ...(this.toolDefaults.get(def.type)?.style ?? {}),
        levels: (this.toolDefaults.get(def.type)?.style?.levels ?? def.defaults?.levels ?? []).map((l) => ({ ...l })),
      },
      params: { ...(def.params ?? {}), ...(this.toolDefaults.get(def.type)?.params ?? {}) },
      locked: false,
      hidden: false,
      z: 0,
      paneIndex,
      createdAt: Date.now(),
    };
  }

  private onDown(e: ChartPointer): boolean {
    if (e.paneIndex < 0) return false;
    const p = { x: e.x, y: e.y };
    const c = this.creating;
    if (c) {
      // Click-click placement of the next anchor.
      this.placePoint(c, p, e);
      c.placed++;
      const needed = this.needed(c.tool);
      if (c.placed >= needed) this.finish();
      else if (c.tool.points === 'multi') c.d.points.push({ ...c.d.points[c.placed - 1]! });
      return true;
    }
    if (this.zoomTool) {
      this.drag = { kind: 'zoom', a: p, b: p };
      return true;
    }
    if (this.measureTool || (e.shiftKey && !this.tool)) {
      const a = this.snapped(p, e, e.paneIndex);
      this.drag = { kind: 'measure', a, b: a };
      this.measureResult = { a, b: a };
      return true;
    }
    const def = this.tool ? getTool(this.tool) : undefined;
    if (def) {
      const a = this.snapped(p, e, e.paneIndex);
      const d = this.newDrawing(def, a, e.paneIndex);
      if (def.points === 'free') d.points = [a];
      this.creating = { tool: def, d, placed: 1, downAt: p, moved: false, clickMode: false };
      this.redraw();
      return true;
    }
    if (this.cursor === 'laser') {
      this.drag = { kind: 'laser' };
      this.pushLaser(p);
      return true;
    }
    if (this.cursor === 'eraser') {
      const id = this.hitTest(e.x, e.y);
      if (id) this.remove([id]);
      return true;
    }
    if (this.measureResult) {
      this.measureResult = null;
      this.emitter.emit('measure', null);
      this.redraw();
    }
    if (!this.lockAll) {
      const h = this.hitHandle(p);
      if (h) {
        const d = this.drawings.find((x) => x.id === h.id)!;
        if (!d.locked) {
          const cursor = this.handlesOf(d)[h.index]?.custom?.cursor;
          this.drag = { kind: 'handle', id: h.id, index: h.index, orig: d.points.map((q) => ({ ...q })), moved: false, ...(cursor ? { cursor } : {}) };
          return true;
        }
      }
      const id = this.hitTest(e.x, e.y);
      if (id) {
        const d = this.drawings.find((x) => x.id === id)!;
        // Selecting a grouped drawing selects its group.
        const groupIds = d.group ? this.drawings.filter((x) => x.group === d.group).map((x) => x.id) : [id];
        if (e.shiftKey) {
          const has = this.selection.includes(id);
          this.setSelection(has ? this.selection.filter((s) => !groupIds.includes(s)) : [...new Set([...this.selection, ...groupIds])]);
        } else if (!this.selection.includes(id)) this.setSelection(groupIds);
        const movable = this.selectedDrawings().filter((x) => !x.locked);
        if (movable.length > 0) {
          this.drag = { kind: 'move', start: p, orig: new Map(movable.map((x) => [x.id, x.points.map((q) => ({ ...q }))])), moved: false };
        }
        return true;
      }
    }
    if (e.ctrlKey || e.metaKey) {
      this.drag = { kind: 'box', start: p, cur: p };
      return true;
    }
    if (this.selection.length) this.setSelection([]);
    return false;
  }

  private needed(def: ToolDefinition): number {
    return typeof def.points === 'number' ? def.points : def.points === 'multi' ? Infinity : 1;
  }

  /** Set the anchor being placed (index = placed) to the pointer, with snapping and constraints. */
  private placePoint(c: Creating, p: P, e: { altKey: boolean; shiftKey: boolean }): void {
    const i = Math.min(c.placed, c.d.points.length - 1);
    let q = p;
    if (e.shiftKey && i > 0) q = constrainAngle(this.toScreen(c.d.points[i - 1]!, c.d.paneIndex), p);
    c.d.points[i] = e.shiftKey && i > 0 ? this.toAnchor(q, c.d.paneIndex) : this.snapped(q, e, c.d.paneIndex);
    // Anchors not yet placed follow the pointer for the rubber-band preview.
    for (let k = i + 1; k < c.d.points.length; k++) c.d.points[k] = { ...c.d.points[i]! };
    c.tool.constrain?.(c.d.points, i, { toScreen: (a) => this.toScreen(a, c.d.paneIndex), toAnchor: (pp) => this.toAnchor(pp, c.d.paneIndex) });
  }

  private onMove(e: ChartPointer, captured: boolean): string | void {
    const p = { x: e.x, y: e.y };
    const c = this.creating;
    if (c) {
      if (c.tool.points === 'free') {
        if (captured) {
          const last = this.toScreen(c.d.points[c.d.points.length - 1]!, c.d.paneIndex);
          if (dist(last, p) >= 2) c.d.points.push(this.toAnchor(p, c.d.paneIndex));
        }
      } else {
        if (captured && !c.clickMode && dist(p, c.downAt) > SLOP) c.moved = true;
        this.placePoint(c, p, e);
      }
      this.redraw();
      return 'crosshair';
    }
    const dr = this.drag;
    if (dr && captured) {
      switch (dr.kind) {
        case 'move': {
          const dx = p.x - dr.start.x;
          const dy = p.y - dr.start.y;
          if (!dr.moved && Math.hypot(dx, dy) < 2) return 'grabbing';
          if (!dr.moved) this.snapshot();
          dr.moved = true;
          this.drawings = this.drawings.map((d) => {
            const orig = dr.orig.get(d.id);
            if (!orig) return d;
            return {
              ...d,
              points: orig.map((a) => {
                const s = this.toScreen(a, d.paneIndex);
                return this.toAnchor({ x: s.x + dx, y: s.y + dy }, d.paneIndex);
              }),
            };
          });
          this.redraw();
          return 'grabbing';
        }
        case 'handle': {
          if (!dr.moved) this.snapshot();
          dr.moved = true;
          this.drawings = this.drawings.map((d) => {
            if (d.id !== dr.id) return d;
            const custom = this.handlesOf({ ...d, points: dr.orig })[dr.index]?.custom ?? null;
            if (custom) return { ...d, points: custom.drag(dr.orig.map((q) => ({ ...q })), this.snapped(p, e, d.paneIndex)) };
            const pts = d.points.map((q) => ({ ...q }));
            let q = p;
            const other = dr.index > 0 ? dr.index - 1 : pts.length > 1 ? 1 : -1;
            if (e.shiftKey && other >= 0) q = constrainAngle(this.toScreen(pts[other]!, d.paneIndex), p);
            pts[dr.index] = e.shiftKey ? this.toAnchor(q, d.paneIndex) : this.snapped(q, e, d.paneIndex);
            getTool(d.type)?.constrain?.(pts, dr.index, { toScreen: (a) => this.toScreen(a, d.paneIndex), toAnchor: (pp) => this.toAnchor(pp, d.paneIndex) });
            return { ...d, points: pts };
          });
          this.redraw();
          return dr.cursor ?? 'grabbing';
        }
        case 'box':
          dr.cur = p;
          this.redraw();
          return 'crosshair';
        case 'measure':
          dr.b = this.snapped(p, e, e.paneIndex >= 0 ? e.paneIndex : 0);
          this.measureResult = { a: dr.a, b: dr.b };
          this.redraw();
          return 'crosshair';
        case 'zoom':
          dr.b = p;
          this.redraw();
          return 'zoom-in';
        case 'laser':
          this.pushLaser(p);
          return 'none';
      }
    }
    // Hover feedback.
    if (this.tool || this.zoomTool || this.measureTool) return this.zoomTool ? 'zoom-in' : 'crosshair';
    if (this.cursor === 'eraser') {
      const over = this.hitTest(e.x, e.y);
      if (over !== (this.hover?.id ?? null)) {
        this.hover = over ? { id: over, handle: -1 } : null;
        this.redraw();
      }
      return this.modeCursor('eraser');
    }
    if (this.cursor === 'laser') return 'none';
    const h = this.lockAll ? null : this.hitHandle(p);
    const id = h ? h.id : this.hitTest(e.x, e.y);
    const next = id ? { id, handle: h ? h.index : -1 } : null;
    if (next?.id !== this.hover?.id || next?.handle !== this.hover?.handle) {
      this.hover = next;
      this.redraw();
    }
    // Handles say how they move (resize arrows); bodies show a hand like links do.
    if (h) return this.handlesOf(this.drawings.find((d) => d.id === h.id)!)[h.index]?.custom?.cursor ?? 'pointer';
    if (id) return this.drawings.find((d) => d.id === id)?.locked ? 'default' : 'pointer';
    return this.cursor === 'dot' ? this.modeCursor('dot') : this.cursor === 'arrow' ? 'default' : undefined;
  }

  private onUp(e: ChartPointer): void {
    const p = { x: e.x, y: e.y };
    const c = this.creating;
    if (c) {
      if (c.tool.points === 'free') {
        this.finish();
        return;
      }
      const needed = this.needed(c.tool);
      if (!c.clickMode && c.moved && c.placed === 1) {
        // Drag creation: release places the second anchor.
        this.placePoint(c, p, e);
        c.placed = 2;
        if (c.placed >= needed) this.finish();
        else {
          c.clickMode = true;
          if (c.tool.points === 'multi') c.d.points.push({ ...c.d.points[1]! });
        }
        return;
      }
      if (needed === 1) {
        this.finish();
        return;
      }
      c.clickMode = true;
      if (c.tool.points === 'multi' && c.d.points.length <= c.placed) c.d.points.push({ ...c.d.points[c.placed - 1]! });
      return;
    }
    const dr = this.drag;
    this.drag = null;
    if (!dr) return;
    switch (dr.kind) {
      case 'move':
        if (dr.moved) this.commit('move');
        break;
      case 'handle':
        if (dr.moved) this.commit('edit-point');
        break;
      case 'box': {
        const x0 = Math.min(dr.start.x, dr.cur.x);
        const x1 = Math.max(dr.start.x, dr.cur.x);
        const y0 = Math.min(dr.start.y, dr.cur.y);
        const y1 = Math.max(dr.start.y, dr.cur.y);
        const ids = this.drawings
          .filter((d) => this.visible(d))
          .filter((d) => d.points.every((a) => {
            const s = this.toScreen(a, d.paneIndex);
            return s.x >= x0 && s.x <= x1 && s.y >= y0 && s.y <= y1;
          }))
          .map((d) => d.id);
        this.setSelection(ids);
        break;
      }
      case 'measure':
        if (this.measureTool) {
          this.measureTool = false;
          this.emitter.emit('toolChange', { tool: this.tool, oneShot: null });
        }
        this.emitter.emit('measure', { a: dr.a, b: dr.b });
        this.redraw();
        break;
      case 'zoom': {
        this.zoomTool = false;
        this.emitter.emit('toolChange', { tool: this.tool, oneShot: null });
        const rect = this.paneRect(0);
        if (Math.abs(dr.b.x - dr.a.x) > 8) {
          const ts = this.chart.timeScale();
          const l0 = ts.xToIndex(Math.min(dr.a.x, dr.b.x) - rect.x);
          const l1 = ts.xToIndex(Math.max(dr.a.x, dr.b.x) - rect.x);
          ts.setVisibleLogicalRange({ from: l0, to: l1 });
          if (Math.abs(dr.b.y - dr.a.y) > 8) {
            const ps = this.chart.priceScale('right', 0);
            const hiP = this.chart.yToPrice(Math.min(dr.a.y, dr.b.y), 0);
            const loP = this.chart.yToPrice(Math.max(dr.a.y, dr.b.y), 0);
            ps.setAutoScale(false);
            ps.setInternalRange(ps.toInternal(Math.min(loP, hiP)), ps.toInternal(Math.max(loP, hiP)));
            this.chart.requestRedraw('main');
          }
        }
        this.redraw();
        break;
      }
      case 'laser':
        break;
    }
  }

  private onDouble(e: ChartPointer): boolean {
    const c = this.creating;
    if (c && c.tool.points === 'multi') {
      // Drop the trailing preview anchor and the duplicate from the second click.
      c.d.points = c.d.points.slice(0, Math.max(2, c.placed - 1));
      this.finish();
      return true;
    }
    const id = this.hitTest(e.x, e.y);
    if (id) {
      const d = this.drawings.find((x) => x.id === id);
      if (d && getTool(d.type)?.textEditable && !d.locked) this.emitter.emit('editText', { id });
      else this.emitter.emit('openSettings', { id });
      return true;
    }
    return false;
  }

  private onKey(e: KeyboardEvent): boolean {
    const mod = e.ctrlKey || e.metaKey;
    if (e.key === 'Escape') {
      if (this.creating) {
        if (this.creating.tool.points === 'multi' && this.creating.placed >= 2) {
          this.creating.d.points = this.creating.d.points.slice(0, this.creating.placed);
          this.finish();
        } else this.creating = null;
        // Esc ends the tool too (even in Stay in drawing mode), not just the half-drawn shape.
        this.setTool(null);
        this.redraw();
        return true;
      }
      if (this.tool || this.zoomTool || this.measureTool || this.cursor === 'eraser' || this.cursor === 'laser') {
        this.setTool(null);
        this.cursor = 'cross';
        return true;
      }
      if (this.selection.length) {
        this.setSelection([]);
        return true;
      }
      return false;
    }
    if (e.key === 'Enter' && this.creating?.tool.points === 'multi' && this.creating.placed >= 2) {
      this.creating.d.points = this.creating.d.points.slice(0, this.creating.placed);
      this.finish();
      return true;
    }
    if ((e.key === 'Delete' || e.key === 'Backspace') && this.selection.length) {
      this.remove(this.selection);
      return true;
    }
    if (mod && e.key.toLowerCase() === 'c' && this.selection.length) {
      this.copy();
      return true;
    }
    if (mod && e.key.toLowerCase() === 'x' && this.selection.length) {
      this.copy();
      this.remove(this.selection);
      return true;
    }
    if (mod && e.key.toLowerCase() === 'v' && clipboard.length) {
      this.paste();
      return true;
    }
    if (mod && e.key.toLowerCase() === 'd' && this.selection.length) {
      this.duplicate();
      return true;
    }
    if (this.history && mod && e.key.toLowerCase() === 'z') {
      if (e.shiftKey) this.redo();
      else this.undo();
      return true;
    }
    return false;
  }

  private finish(): void {
    const c = this.creating;
    if (!c) return;
    this.creating = null;
    const d = c.d;
    if (c.tool.points === 'free' && d.points.length < 2) {
      this.redraw();
      return;
    }
    if (typeof c.tool.points === 'number') d.points = d.points.slice(0, c.tool.points);
    c.tool.init?.(d, this.context(d, false));
    // Brushes stay armed for the next stroke (Esc or another tool ends them) and leave nothing selected.
    this.add([d], !c.tool.sticky);
    if (!this.stayInDrawingMode && !c.tool.sticky) this.setTool(null);
    if (c.tool.editOnCreate) this.emitter.emit('editText', { id: d.id });
  }

  /** SVG cursors for the dot and eraser modes, coloured from the chart theme. */
  private modeCursor(kind: 'dot' | 'eraser'): string {
    const th = this.chart.getTheme();
    const key = `${kind}|${th.textStrong}|${th.background}`;
    let c = this.cursorCache.get(key);
    if (!c) {
      const svg =
        kind === 'dot'
          ? `<svg xmlns="http://www.w3.org/2000/svg" width="16" height="16"><circle cx="8" cy="8" r="3" fill="${th.textStrong}" stroke="${th.background}" stroke-width="1.5"/></svg>`
          : `<svg xmlns="http://www.w3.org/2000/svg" width="22" height="22" fill="none" stroke-linejoin="round"><path d="M8.5 19.5h11M3.6 13.4l8.8-8.8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8l-8.9 8.9H6.3l-2.7-2.7a2 2 0 0 1 0-2.8zM8 9l6 6" stroke="${th.background}" stroke-width="3.2"/><path d="M8.5 19.5h11M3.6 13.4l8.8-8.8a2 2 0 0 1 2.8 0l3.2 3.2a2 2 0 0 1 0 2.8l-8.9 8.9H6.3l-2.7-2.7a2 2 0 0 1 0-2.8zM8 9l6 6" stroke="${th.textStrong}" stroke-width="1.5"/></svg>`;
      const hot = kind === 'dot' ? '8 8' : '5 18';
      c = `url("data:image/svg+xml,${encodeURIComponent(svg)}") ${hot}, ${kind === 'dot' ? 'crosshair' : 'default'}`;
      this.cursorCache.set(key, c);
    }
    return c;
  }

  // ==================================================================
  // Rendering
  // ==================================================================

  private redraw(): void {
    this.chart.requestRedraw('drawings');
  }

  private pushLaser(p: P): void {
    this.laser.push({ p, t: performance.now() });
    if (!this.laserRaf) {
      const tick = (): void => {
        const now = performance.now();
        this.laser = this.laser.filter((q) => now - q.t < 700);
        this.redraw();
        this.laserRaf = this.laser.length ? requestAnimationFrame(tick) : 0;
      };
      this.laserRaf = requestAnimationFrame(tick);
    }
  }

  private render(ctx: DrawContext): void {
    this.lastCtx = ctx;
    this.shapeCache.clear();
    const th = this.chart.getTheme();
    const sorted = [...this.drawings].sort((a, b) => a.z - b.z);
    for (const d of sorted) {
      if (!this.visible(d)) continue;
      const shapes = this.shapesFor(d);
      this.shapeCache.set(d.id, shapes);
      const rect = this.paneRect(d.paneIndex);
      ctx.save();
      ctx.clip(rect.x, rect.y, rect.w, rect.h);
      renderShapes(ctx, shapes, this.defaults(rect, d, this.hover?.id === d.id || this.selection.includes(d.id)), () => this.redraw());
      ctx.restore();
    }
    // Creation preview.
    const c = this.creating;
    if (c) {
      const rect = this.paneRect(c.d.paneIndex);
      ctx.save();
      ctx.clip(rect.x, rect.y, rect.w, rect.h);
      renderShapes(ctx, this.shapesFor(c.d, true), this.defaults(rect, c.d, false), () => this.redraw());
      ctx.restore();
      this.drawHandles(ctx, c.d, th.background);
    }
    // Handles of selected drawings.
    for (const d of sorted) if (this.selection.includes(d.id) && this.visible(d)) this.drawHandles(ctx, d, th.background);
    // Box selection.
    const dr = this.drag;
    if (dr?.kind === 'box' || dr?.kind === 'zoom') {
      const a = dr.kind === 'box' ? dr.start : dr.a;
      const b = dr.kind === 'box' ? dr.cur : dr.b;
      ctx.roundRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y), 0, 'rgba(91,140,255,0.10)', { color: 'rgba(91,140,255,0.8)', width: 1, dash: [4, 3] });
    }
    if (this.measureResult) this.drawMeasure(ctx, this.measureResult);
    if (this.laser.length > 1) {
      const now = performance.now();
      for (let i = 1; i < this.laser.length; i++) {
        const a = this.laser[i - 1]!;
        const b = this.laser[i]!;
        const alpha = Math.max(0, 1 - (now - b.t) / 700);
        ctx.line(a.p.x, a.p.y, b.p.x, b.p.y, { color: `rgba(255,70,90,${alpha.toFixed(3)})`, width: 3 });
      }
    }
    this.emitter.emit('view', {});
  }

  private drawHandles(ctx: DrawContext, d: Drawing, bg: string): void {
    if (d.locked || this.lockAll) return;
    const xs: number[] = [];
    const ys: number[] = [];
    for (const h of this.handlesOf(d)) {
      if (h.shape === 'square') ctx.roundRect(h.p.x - HANDLE_R, h.p.y - HANDLE_R, HANDLE_R * 2, HANDLE_R * 2, 2, bg, { color: d.style.color, width: 2 });
      else {
        xs.push(h.p.x);
        ys.push(h.p.y);
      }
    }
    ctx.circles(xs, ys, xs.length, HANDLE_R, bg, { color: d.style.color, width: 2 });
  }

  private drawMeasure(ctx: DrawContext, m: { a: Anchor; b: Anchor }): void {
    const th = this.chart.getTheme();
    const a = this.toScreen(m.a);
    const b = this.toScreen(m.b);
    const up = m.b.price >= m.a.price;
    const col = up ? th.up : th.down;
    ctx.roundRect(Math.min(a.x, b.x), Math.min(a.y, b.y), Math.abs(b.x - a.x), Math.abs(b.y - a.y), 0, up ? 'rgba(31,191,143,0.14)' : 'rgba(239,79,107,0.14)');
    ctx.line(a.x, (a.y + b.y) / 2, b.x, (a.y + b.y) / 2, { color: col, width: 1 });
    ctx.line((a.x + b.x) / 2, a.y, (a.x + b.x) / 2, b.y, { color: col, width: 1 });
    const text = measureText(this.chart, m.a, m.b);
    const font = `12px ${th.fontFamily}`;
    const lines = text.split('\n');
    const w = Math.max(...lines.map((l) => ctx.measureText(l, font))) + 16;
    const h = lines.length * 17 + 8;
    const x = (a.x + b.x) / 2 - w / 2;
    const y = up ? Math.min(a.y, b.y) - h - 6 : Math.max(a.y, b.y) + 6;
    ctx.roundRect(x, y, w, h, 4, col);
    lines.forEach((l, i) => ctx.text(l, x + w / 2, y + 4 + 17 * (i + 0.5), { color: '#fff', font, align: 'center', baseline: 'middle' }));
  }
}

/**
 * Move one end of a freehand stroke to `to` while the other end stays put: every point is
 * scaled along time and price relative to the fixed end; along an axis where both ends coincide,
 * points shift in proportion to their distance from the fixed end.
 */
export function stretchStroke(orig: Anchor[], end: number, to: Anchor): Anchor[] {
  const a = orig[end]!;
  const o = orig[end === 0 ? orig.length - 1 : 0]!;
  const dt = a.time - o.time;
  const dp = a.price - o.price;
  const n = orig.length;
  return orig.map((q, i) => {
    // How far this point is from the fixed end toward the dragged one (0..1), for axes that cannot scale.
    const w = dt !== 0 ? (q.time - o.time) / dt : dp !== 0 ? (q.price - o.price) / dp : n > 1 ? (end === 0 ? n - 1 - i : i) / (n - 1) : 1;
    return {
      time: dt !== 0 ? o.time + ((q.time - o.time) * (to.time - o.time)) / dt : q.time + (to.time - a.time) * w,
      price: dp !== 0 ? o.price + ((q.price - o.price) * (to.price - o.price)) / dp : q.price + (to.price - a.price) * w,
    };
  });
}

/** Price change, percent, bars and time span between two anchors. */
export function measureText(chart: Chart, a: Anchor, b: Anchor): string {
  const prec = chart.mainSeries()?.precision ?? 2;
  const dp = b.price - a.price;
  const pct = a.price !== 0 ? (dp / Math.abs(a.price)) * 100 : 0;
  const ts = chart.timeScale();
  const bars = Math.round(ts.timeToLogical(b.time) - ts.timeToLogical(a.time));
  const span = Math.abs(b.time - a.time);
  const d = Math.floor(span / 86_400_000);
  const h = Math.floor((span % 86_400_000) / 3_600_000);
  const m = Math.floor((span % 3_600_000) / 60_000);
  const spanText = d > 0 ? `${d}d ${h}h` : h > 0 ? `${h}h ${m}m` : `${m}m`;
  return `${dp >= 0 ? '+' : ''}${formatPrice(dp, prec)} (${pct >= 0 ? '+' : ''}${pct.toFixed(2)}%)\n${bars} bars, ${spanText}`;
}
