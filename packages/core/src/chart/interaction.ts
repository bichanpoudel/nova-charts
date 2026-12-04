import type { TimeScale, ZoomAnchor } from '../scales/time-scale';
import type { PriceScale } from '../scales/price-scale';


/** Wheel zoom: log-factor per pixel of vertical wheel delta, and the largest step one event may take. */
export const WHEEL_ZOOM_PER_PX = 0.001;
export const WHEEL_MAX_STEP = 0.12;

export type HitRegionKind = 'pane' | 'price-axis' | 'time-axis' | 'separator' | 'none';

export interface HitRegion {
  kind: HitRegionKind;
  paneIndex: number;
  /** For price axes. */
  side?: 'left' | 'right';
  /** For separators: index of the pane above. */
  separator?: number;
}

/** Pointer information passed to an external input handler (chart CSS px). */
export interface ChartPointer {
  x: number;
  y: number;
  /** Pane under the pointer, -1 outside panes. */
  paneIndex: number;
  region: HitRegionKind;
  button: number;
  shiftKey: boolean;
  altKey: boolean;
  ctrlKey: boolean;
  metaKey: boolean;
  pointerType: string;
  clientX: number;
  clientY: number;
}

/**
 * Hook that sees input before chart navigation (used by the drawing framework).
 * Returning true from pointerDown captures the pointer until pointerUp.
 */
export interface ChartInputHandler {
  pointerDown?(e: ChartPointer): boolean;
  /** `captured` is true while a captured drag is in progress. Return a CSS cursor to override it while hovering. */
  pointerMove?(e: ChartPointer, captured: boolean): string | void;
  pointerUp?(e: ChartPointer): void;
  doubleClick?(e: ChartPointer): boolean;
  keyDown?(e: KeyboardEvent): boolean;
  pointerLeave?(): void;
}

/** What the interaction controller needs from the chart. */
export interface InteractionHost {
  readonly root: HTMLElement;
  readonly ts: TimeScale;
  hitRegion(x: number, y: number): HitRegion;
  paneLeft(): number;
  paneScale(paneIndex: number, side: 'left' | 'right'): PriceScale;
  /** Main scale used for vertical panning in a pane. */
  panePrimaryScale(paneIndex: number): PriceScale;
  paneTop(paneIndex: number): number;
  setPointer(x: number, y: number): void;
  clearPointer(): void;
  resizeSeparator(index: number, dy: number): void;
  setHoverSeparator(index: number): void;
  onClick(x: number, y: number): void;
  onDoubleClick(region: HitRegion, x?: number, y?: number): void;
  /** Whether a fling with this pointer type should continue with inertia. */
  inertiaEnabled(pointerType: string): boolean;
  /** Default zoom anchor (wheel, keyboard, time-axis drag). */
  zoomAnchor(): ZoomAnchor;
  /** Reset time and price scales (Alt+R). */
  resetScales(): void;
  invalidateMain(): void;
  /** Optional external handler that gets input first. */
  inputHandler(): ChartInputHandler | null;
}

interface PointerInfo {
  x: number;
  y: number;
}

type DragMode =
  | { kind: 'pan'; paneIndex: number; lastX: number; lastY: number; vScale: PriceScale | null; moved: boolean; startX: number; startY: number }
  | { kind: 'price-scale'; scale: PriceScale; lastY: number; anchorY: number }
  | { kind: 'time-scale'; lastX: number }
  | { kind: 'separator'; index: number; lastY: number }
  | { kind: 'pinch'; dist: number; midX: number; midY: number }
  | { kind: 'external' };

const CLICK_SLOP = 4;

/**
 * Pointer, wheel, touch and keyboard handling. Pure navigation: drawing
 * tools hook in ahead of this controller in a later phase.
 */
export class InteractionController {
  private readonly host: InteractionHost;
  private readonly pointers = new Map<number, PointerInfo>();
  private drag: DragMode | null = null;
  private velocity: Array<{ t: number; x: number }> = [];
  private kineticRaf = 0;
  private pointerType = 'mouse';
  private readonly disposers: Array<() => void> = [];

  constructor(host: InteractionHost) {
    this.host = host;
    const el = host.root;
    const on = <K extends keyof HTMLElementEventMap>(
      type: K,
      fn: (e: HTMLElementEventMap[K]) => void,
      opts?: AddEventListenerOptions,
    ): void => {
      el.addEventListener(type, fn as EventListener, opts);
      this.disposers.push(() => el.removeEventListener(type, fn as EventListener, opts));
    };
    on('pointerdown', (e) => this.onPointerDown(e));
    on('pointermove', (e) => this.onPointerMove(e));
    on('pointerup', (e) => this.onPointerUp(e));
    on('pointercancel', (e) => this.onPointerUp(e));
    on('pointerleave', (e) => {
      if (!this.drag) host.inputHandler()?.pointerLeave?.();
      if (e.pointerType === 'mouse' && !this.drag) host.clearPointer();
      host.setHoverSeparator(-1);
    });
    on('wheel', (e) => this.onWheel(e), { passive: false });
    on('dblclick', (e) => {
      const p = this.local(e);
      if (host.inputHandler()?.doubleClick?.(this.pointer(e))) return;
      host.onDoubleClick(host.hitRegion(p.x, p.y), p.x, p.y);
    });
    on('keydown', (e) => this.onKey(e));
  }

  destroy(): void {
    this.stopKinetic();
    for (const d of this.disposers) d();
    this.disposers.length = 0;
  }

  private local(e: MouseEvent): PointerInfo {
    const r = this.host.root.getBoundingClientRect();
    return { x: e.clientX - r.left, y: e.clientY - r.top };
  }

  private pointer(e: MouseEvent | PointerEvent): ChartPointer {
    const p = this.local(e);
    const r = this.host.hitRegion(p.x, p.y);
    return {
      x: p.x,
      y: p.y,
      paneIndex: r.kind === 'pane' ? r.paneIndex : -1,
      region: r.kind,
      button: e.button,
      shiftKey: e.shiftKey,
      altKey: e.altKey,
      ctrlKey: e.ctrlKey,
      metaKey: e.metaKey,
      pointerType: 'pointerType' in e ? e.pointerType : 'mouse',
      clientX: e.clientX,
      clientY: e.clientY,
    };
  }

  private setCursor(c: string): void {
    this.host.root.style.cursor = c;
  }

  private onPointerDown(e: PointerEvent): void {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    this.stopKinetic();
    const p = this.local(e);
    this.pointerType = e.pointerType;
    this.pointers.set(e.pointerId, p);
    try {
      this.host.root.setPointerCapture(e.pointerId);
    } catch {
      // Synthetic events in tests may not be capturable.
    }
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()] as [PointerInfo, PointerInfo];
      this.drag = { kind: 'pinch', dist: Math.hypot(a.x - b.x, a.y - b.y), midX: (a.x + b.x) / 2, midY: (a.y + b.y) / 2 };
      return;
    }
    if (this.pointers.size > 2) return;
    const handler = this.host.inputHandler();
    if (handler?.pointerDown?.(this.pointer(e))) {
      this.drag = { kind: 'external' };
      return;
    }
    const region = this.host.hitRegion(p.x, p.y);
    switch (region.kind) {
      case 'pane': {
        const ps = this.host.panePrimaryScale(region.paneIndex);
        this.drag = {
          kind: 'pan',
          paneIndex: region.paneIndex,
          lastX: p.x,
          lastY: p.y,
          startX: p.x,
          startY: p.y,
          vScale: ps.isAutoScale() ? null : ps,
          moved: false,
        };
        this.velocity = [{ t: performance.now(), x: p.x }];
        if (e.pointerType !== 'mouse') this.host.setPointer(p.x, p.y);
        break;
      }
      case 'price-axis': {
        const scale = this.host.paneScale(region.paneIndex, region.side ?? 'right');
        this.drag = { kind: 'price-scale', scale, lastY: p.y, anchorY: scale.top + scale.height / 2 };
        this.setCursor('ns-resize');
        break;
      }
      case 'time-axis':
        this.drag = { kind: 'time-scale', lastX: p.x };
        this.setCursor('ew-resize');
        break;
      case 'separator':
        this.drag = { kind: 'separator', index: region.separator ?? 0, lastY: p.y };
        break;
      default:
        this.drag = null;
    }
  }

  private onPointerMove(e: PointerEvent): void {
    const p = this.local(e);
    if (this.pointers.has(e.pointerId)) this.pointers.set(e.pointerId, p);
    const d = this.drag;
    if (d?.kind === 'external') {
      this.host.inputHandler()?.pointerMove?.(this.pointer(e), true);
      this.host.setPointer(p.x, p.y);
      return;
    }
    if (!d) {
      const region = this.host.hitRegion(p.x, p.y);
      this.host.setHoverSeparator(region.kind === 'separator' ? (region.separator ?? -1) : -1);
      const custom = this.host.inputHandler()?.pointerMove?.(this.pointer(e), false);
      this.setCursor(
        custom
          ? custom
          : region.kind === 'price-axis'
            ? 'ns-resize'
            : region.kind === 'time-axis'
              ? 'ew-resize'
              : region.kind === 'separator'
                ? 'row-resize'
                : 'crosshair',
      );
      if (region.kind === 'pane') this.host.setPointer(p.x, p.y);
      else this.host.clearPointer();
      return;
    }
    const ts = this.host.ts;
    switch (d.kind) {
      case 'pan': {
        const dx = p.x - d.lastX;
        const dy = p.y - d.lastY;
        if (!d.moved && Math.hypot(p.x - d.startX, p.y - d.startY) > CLICK_SLOP) {
          d.moved = true;
          this.setCursor('grabbing');
        }
        if (d.moved) {
          if (dx !== 0) ts.scrollByPixels(dx);
          if (d.vScale && dy !== 0) d.vScale.pan(dy);
          const now = performance.now();
          this.velocity.push({ t: now, x: p.x });
          while (this.velocity.length > 2 && now - this.velocity[0]!.t > 100) this.velocity.shift();
        }
        d.lastX = p.x;
        d.lastY = p.y;
        this.host.setPointer(p.x, p.y);
        break;
      }
      case 'price-scale': {
        const dy = p.y - d.lastY;
        d.lastY = p.y;
        if (dy !== 0) d.scale.zoom(Math.exp(dy * 0.006), d.anchorY);
        break;
      }
      case 'time-scale': {
        const dx = p.x - d.lastX;
        d.lastX = p.x;
        if (dx !== 0) ts.zoomAnchored(Math.exp(-dx * 0.006), this.keyboardAnchor());
        break;
      }
      case 'separator': {
        const dy = p.y - d.lastY;
        d.lastY = p.y;
        if (dy !== 0) this.host.resizeSeparator(d.index, dy);
        break;
      }
      case 'pinch': {
        if (this.pointers.size < 2) return;
        const [a, b] = [...this.pointers.values()] as [PointerInfo, PointerInfo];
        const dist = Math.hypot(a.x - b.x, a.y - b.y);
        const midX = (a.x + b.x) / 2;
        const midY = (a.y + b.y) / 2;
        if (d.dist > 0 && dist > 0) ts.zoomAt(midX - this.host.paneLeft(), dist / d.dist);
        ts.scrollByPixels(midX - d.midX);
        d.dist = dist;
        d.midX = midX;
        d.midY = midY;
        break;
      }
    }
  }

  private onPointerUp(e: PointerEvent): void {
    const p = this.local(e);
    this.pointers.delete(e.pointerId);
    const d = this.drag;
    if (d?.kind === 'pinch') {
      // Continue panning with the remaining finger, if any.
      this.drag = null;
      return;
    }
    this.drag = null;
    if (d?.kind === 'external') {
      this.host.inputHandler()?.pointerUp?.(this.pointer(e));
      if (e.pointerType !== 'mouse') this.host.clearPointer();
      return;
    }
    this.setCursor('crosshair');
    if (d?.kind === 'pan') {
      if (!d.moved) this.host.onClick(p.x, p.y);
      else if (this.host.inertiaEnabled(this.pointerType)) this.startKinetic();
    }
    if (e.pointerType !== 'mouse') this.host.clearPointer();
  }

  private startKinetic(): void {
    const v = this.velocity;
    if (v.length < 2) return;
    const a = v[0]!;
    const b = v[v.length - 1]!;
    const dt = b.t - a.t;
    if (dt <= 0 || performance.now() - b.t > 60) return;
    let speed = (b.x - a.x) / dt; // px per ms
    if (Math.abs(speed) < 0.25) return;
    let last = performance.now();
    const step = (now: number): void => {
      const elapsed = Math.min(64, now - last);
      last = now;
      this.host.ts.scrollByPixels(speed * elapsed);
      speed *= Math.exp(-elapsed / 320);
      if (Math.abs(speed) > 0.02) this.kineticRaf = requestAnimationFrame(step);
      else this.kineticRaf = 0;
    };
    this.kineticRaf = requestAnimationFrame(step);
  }

  private stopKinetic(): void {
    if (this.kineticRaf) cancelAnimationFrame(this.kineticRaf);
    this.kineticRaf = 0;
  }

  private onWheel(e: WheelEvent): void {
    const p = this.local(e);
    const region = this.host.hitRegion(p.x, p.y);
    if (region.kind === 'none' || region.kind === 'separator') return;
    e.preventDefault();
    this.stopKinetic();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? this.host.root.clientHeight : 1;
    let dx = e.deltaX * unit;
    let dy = e.deltaY * unit;
    if (e.shiftKey && dx === 0) {
      dx = dy;
      dy = 0;
    }
    const ts = this.host.ts;
    if (region.kind === 'price-axis' && Math.abs(dy) > 0) {
      const scale = this.host.paneScale(region.paneIndex, region.side ?? 'right');
      scale.zoom(Math.exp(dy * 0.0015), scale.top + scale.height / 2);
      return;
    }
    if (Math.abs(dx) > Math.abs(dy)) {
      ts.scrollByPixels(-dx);
      return;
    }
    if (dy !== 0) {
      // Ctrl/Cmd temporarily anchors at the cursor (trackpad pinch also sends ctrlKey).
      const mode: ZoomAnchor = e.ctrlKey || e.metaKey ? 'cursor' : this.host.zoomAnchor();
      // About 10% per wheel notch (100 px); one event never zooms more than ~12%, so fast
      // wheels and high-resolution mice stay controllable. Trackpad pinch (ctrl, small deltas) is finer.
      const k = e.ctrlKey && Math.abs(dy) < 50 ? 0.008 : WHEEL_ZOOM_PER_PX;
      const step = Math.max(-WHEEL_MAX_STEP, Math.min(WHEEL_MAX_STEP, -dy * k));
      ts.zoomAnchored(Math.exp(step), mode, p.x - this.host.paneLeft());
    }
  }

  /** Anchor for zooms that have no cursor position. */
  private keyboardAnchor(): ZoomAnchor {
    const a = this.host.zoomAnchor();
    return a === 'cursor' ? 'live' : a;
  }

  private onKey(e: KeyboardEvent): void {
    if (this.host.inputHandler()?.keyDown?.(e)) {
      e.preventDefault();
      return;
    }
    const ts = this.host.ts;
    const step = Math.max(40, ts.width * 0.1);
    if (e.altKey && (e.key === 'r' || e.key === 'R')) {
      this.host.resetScales();
      e.preventDefault();
      return;
    }
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    let handled = true;
    switch (e.key) {
      case 'ArrowLeft':
        ts.scrollByPixels(e.shiftKey ? step * 4 : step);
        break;
      case 'ArrowRight':
        ts.scrollByPixels(e.shiftKey ? -step * 4 : -step);
        break;
      case 'ArrowUp':
      case '+':
      case '=':
        ts.zoomAnchored(1.2, this.keyboardAnchor());
        break;
      case 'ArrowDown':
      case '-':
        ts.zoomAnchored(1 / 1.2, this.keyboardAnchor());
        break;
      case 'Home':
        ts.setVisibleLogicalRange({ from: 0, to: Math.max(10, ts.width / ts.barSpacing) });
        break;
      case 'End':
        ts.scrollToRealtime();
        break;
      default:
        handled = false;
    }
    if (handled) e.preventDefault();
  }
}
