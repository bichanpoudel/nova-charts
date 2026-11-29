import type { Chart, DrawContext } from '@nova-charts/core';
import type { DataAdapter, SymbolInfo } from '@nova-charts/data';
import { useEffect, useRef, useState, type FormEvent } from 'react';
import { chartRegistry } from './chart/registry';
import { IconTrash } from './icons';
import { cn, Modal } from './primitives';
import { activeChart, newId, useTerminal, useTerminalApi } from './state/store';

export type AlertCondition = 'crosses' | 'crosses-up' | 'crosses-down' | 'above' | 'below';

export interface PriceAlert {
  id: string;
  symbol: string;
  condition: AlertCondition;
  price: number;
  /** Fire once and then deactivate, or every time the condition is met (at most once per minute). */
  once: boolean;
  active: boolean;
  message: string;
  createdAt: number;
  triggeredAt?: number;
}

export const CONDITION_LABEL: Record<AlertCondition, string> = {
  crosses: 'Crosses',
  'crosses-up': 'Crosses up',
  'crosses-down': 'Crosses down',
  above: 'Is above',
  below: 'Is below',
};

/** Pure check, exported for tests. `prev` is the previous price (NaN on the first tick). */
export function alertHit(a: Pick<PriceAlert, 'condition' | 'price'>, prev: number, cur: number): boolean {
  const p = a.price;
  switch (a.condition) {
    case 'above':
      return cur > p;
    case 'below':
      return cur < p;
    case 'crosses-up':
      return Number.isFinite(prev) && prev < p && cur >= p;
    case 'crosses-down':
      return Number.isFinite(prev) && prev > p && cur <= p;
    default:
      return Number.isFinite(prev) && ((prev < p && cur >= p) || (prev > p && cur <= p));
  }
}

function beep(): void {
  try {
    const AC = window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext;
    if (!AC) return;
    const ctx = new AC();
    const o = ctx.createOscillator();
    const g = ctx.createGain();
    o.frequency.value = 880;
    g.gain.setValueAtTime(0.0001, ctx.currentTime);
    g.gain.exponentialRampToValueAtTime(0.2, ctx.currentTime + 0.02);
    g.gain.exponentialRampToValueAtTime(0.0001, ctx.currentTime + 0.5);
    o.connect(g).connect(ctx.destination);
    o.start();
    o.stop(ctx.currentTime + 0.55);
    o.onended = () => void ctx.close();
  } catch {
    /* audio is best effort */
  }
}

/**
 * Watches every active alert's symbol through the data adapter (independently of which
 * charts are open) and fires notifications.
 */
export function AlertEngine({ adapter }: { adapter: DataAdapter }): null {
  const api = useTerminalApi();
  const alerts = useTerminal((s) => s.prefs.alerts);
  const symbols = [...new Set(alerts.filter((a) => a.active).map((a) => a.symbol))].sort().join('|');
  const last = useRef(new Map<string, number>());
  useEffect(() => {
    if (!symbols) return;
    let cancelled = false;
    const subs: string[] = [];
    for (const sym of symbols.split('|')) {
      void adapter
        .resolveSymbol(sym)
        .then(async (info: SymbolInfo) => {
          // Prime with recent history: gives a starting price and lets feeds that need it start streaming.
          const { bars } = await adapter.getBars(info, '1m', Date.now() - 3 * 3_600_000, Date.now(), { countBack: 2 });
          if (cancelled) return;
          const check = (bar: { close: number }): void => {
              const prev = last.current.get(sym) ?? NaN;
              const cur = bar.close;
              last.current.set(sym, cur);
              const s = api.getState();
              const now = Date.now();
              const fired: PriceAlert[] = [];
              for (const a of s.prefs.alerts) {
                if (!a.active || a.symbol !== sym) continue;
                if (!a.once && a.triggeredAt && now - a.triggeredAt < 60_000) continue;
                if (alertHit(a, prev, cur)) fired.push(a);
              }
              if (!fired.length) return;
              s.setPrefs({ alerts: s.prefs.alerts.map((a) => (fired.some((f) => f.id === a.id) ? { ...a, triggeredAt: now, active: a.once ? false : a.active } : a)) });
              for (const a of fired) {
                const text = a.message || `${sym.split(':').pop()} ${CONDITION_LABEL[a.condition].toLowerCase()} ${a.price}`;
                s.notify(`Alert: ${text} (price ${cur})`, 'success');
                if (s.prefs.alertSound) beep();
                if (s.prefs.alertDesktop && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
                  try {
                    new Notification('Price alert', { body: text, tag: a.id });
                  } catch {
                    /* some browsers only allow notifications from a service worker */
                  }
                }
              }
          };
          if (bars.length) check({ close: bars.close[bars.length - 1]! });
          subs.push(adapter.subscribe(info, '1m', check));
        })
        .catch(() => undefined);
    }
    return () => {
      cancelled = true;
      for (const id of subs) adapter.unsubscribe(id);
    };
  }, [adapter, api, symbols]);
  return null;
}

/** Dashed price lines with a bell label for a chart's active alerts. */
export function paintAlertLines(ctx: DrawContext, chart: Chart, alerts: readonly PriceAlert[], symbol: string): void {
  const pane = chart.pane(0);
  if (!pane) return;
  const x0 = chart.paneLeft();
  const w = chart.timeScale().width;
  const font = '12px system-ui, sans-serif';
  for (const a of alerts) {
    if (!a.active || a.symbol !== symbol) continue;
    const y = chart.priceToY(a.price, 0);
    if (!Number.isFinite(y) || y < pane.top || y > pane.top + pane.height) continue;
    ctx.hLine(y, x0, x0 + w, { color: 'rgba(247,181,0,0.85)', width: 1, dash: [5, 4] });
    const label = `⏰ ${CONDITION_LABEL[a.condition]} ${a.price}`;
    const tw = ctx.measureText(label, font) + 12;
    ctx.roundRect(x0 + w - tw - 6, y - 10, tw, 20, 4, 'rgba(247,181,0,0.95)');
    ctx.text(label, x0 + w - tw / 2 - 6, y, { color: '#1b1b1b', font, align: 'center', baseline: 'middle' });
  }
}

/** Create and manage alerts. */
export function AlertsDialog(): JSX.Element {
  const api = useTerminalApi();
  const req = useTerminal((s) => s.alertDialog);
  const alerts = useTerminal((s) => s.prefs.alerts);
  const sound = useTerminal((s) => s.prefs.alertSound);
  const desktop = useTerminal((s) => s.prefs.alertDesktop);
  const symbol = useTerminal((s) => activeChart(s).symbol);
  const [condition, setCondition] = useState<AlertCondition>('crosses');
  const [price, setPrice] = useState('');
  const [once, setOnce] = useState(true);
  const [message, setMessage] = useState('');
  useEffect(() => {
    if (!req) return;
    const chart = chartRegistry.get(activeChart(api.getState()).id);
    const last = chart?.mainSeries()?.store.last()?.close;
    const p = req.price ?? last;
    setPrice(p !== undefined && Number.isFinite(p) ? String(+p.toPrecision(8)) : '');
    setMessage('');
    setCondition('crosses');
  }, [req, api]);
  const close = (): void => api.getState().setUi({ alertDialog: null });
  const create = (e: FormEvent): void => {
    e.preventDefault();
    const p = Number(price);
    if (!Number.isFinite(p) || p <= 0) return;
    const s = api.getState();
    const alert: PriceAlert = { id: newId('a'), symbol, condition, price: p, once, active: true, message: message.trim().slice(0, 200), createdAt: Date.now() };
    s.setPrefs({ alerts: [...s.prefs.alerts, alert] });
    s.notify(`Alert created: ${symbol.split(':').pop()} ${CONDITION_LABEL[condition].toLowerCase()} ${p}`, 'success');
    if (desktop && typeof Notification !== 'undefined' && Notification.permission === 'default') void Notification.requestPermission();
  };
  const update = (id: string, patch: Partial<PriceAlert>): void => {
    const s = api.getState();
    s.setPrefs({ alerts: s.prefs.alerts.map((a) => (a.id === id ? { ...a, ...patch } : a)) });
  };
  const field = 'nv-input h-10 w-full text-[15px]';
  return (
    <Modal open={!!req} onOpenChange={(o) => !o && close()} title="Alerts" wide>
      <div className="grid max-h-[min(600px,calc(100vh-140px))] grid-cols-1 overflow-y-auto md:grid-cols-[minmax(0,1fr)_minmax(0,1.1fr)]" data-testid="alerts-dialog">
        <form onSubmit={create} className="flex flex-col gap-3 border-line p-5 md:border-r">
          <div className="text-[14px] font-semibold uppercase tracking-wide text-muted">New alert on {symbol.split(':').pop()}</div>
          <label className="flex flex-col gap-1.5">
            <span className="text-muted">Condition</span>
            <select className={field} value={condition} onChange={(e) => setCondition(e.target.value as AlertCondition)} data-testid="alert-condition">
              {(Object.keys(CONDITION_LABEL) as AlertCondition[]).map((c) => (
                <option key={c} value={c}>
                  Price {CONDITION_LABEL[c].toLowerCase()}
                </option>
              ))}
            </select>
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-muted">Price</span>
            <input className={field} type="number" step="any" min="0" required value={price} onChange={(e) => setPrice(e.target.value)} data-testid="alert-price" />
          </label>
          <label className="flex flex-col gap-1.5">
            <span className="text-muted">Message (optional)</span>
            <input className={field} maxLength={200} value={message} placeholder="e.g. Breakout above resistance" onChange={(e) => setMessage(e.target.value)} />
          </label>
          <div className="flex flex-wrap gap-4 pt-1 text-[15px]">
            <label className="flex items-center gap-2">
              <input type="radio" checked={once} onChange={() => setOnce(true)} /> Once
            </label>
            <label className="flex items-center gap-2">
              <input type="radio" checked={!once} onChange={() => setOnce(false)} /> Every time (max once a minute)
            </label>
          </div>
          <div className="flex flex-wrap gap-4 text-[15px]">
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={sound} onChange={(e) => api.getState().setPrefs({ alertSound: e.target.checked })} /> Play sound
            </label>
            <label className="flex items-center gap-2">
              <input type="checkbox" checked={desktop} onChange={(e) => api.getState().setPrefs({ alertDesktop: e.target.checked })} /> Desktop notification
            </label>
          </div>
          <button type="submit" className="mt-2 h-11 rounded-md bg-accent font-medium text-accent-fg hover:bg-accent-hover" data-testid="alert-create">
            Create alert
          </button>
          <p className="text-[13px] text-muted">Alerts run while this page is open. Connect a server-side alert service through your data adapter for 24/7 alerts.</p>
        </form>
        <div className="flex min-h-0 flex-col p-5">
          <div className="mb-2 text-[14px] font-semibold uppercase tracking-wide text-muted">Your alerts ({alerts.length})</div>
          {alerts.length === 0 && <p className="py-8 text-center text-muted">No alerts yet.</p>}
          <ul className="flex flex-col gap-2" data-testid="alert-list">
            {[...alerts].reverse().map((a) => (
              <li key={a.id} className={cn('flex items-center gap-3 rounded-md border border-line px-3 py-2.5', !a.active && 'opacity-60')} data-testid="alert-row">
                <button
                  type="button"
                  role="switch"
                  aria-checked={a.active}
                  aria-label={a.active ? 'Pause alert' : 'Resume alert'}
                  onClick={() => update(a.id, { active: !a.active })}
                  className={cn('relative h-6 w-10 shrink-0 rounded-full', a.active ? 'bg-accent' : 'border border-line bg-hover')}
                >
                  <span className={cn('absolute top-0.5 h-4 w-4 rounded-full bg-white transition-[left]', a.active ? 'left-[18px]' : 'left-0.5')} />
                </button>
                <div className="min-w-0 flex-1">
                  <div className="truncate font-medium">
                    {a.symbol.split(':').pop()} · {CONDITION_LABEL[a.condition]} {a.price}
                  </div>
                  <div className="truncate text-[13px] text-muted">
                    {a.message || (a.once ? 'Once' : 'Every time')}
                    {a.triggeredAt ? ` · last fired ${new Date(a.triggeredAt).toLocaleString()}` : ''}
                  </div>
                </div>
                <button type="button" className="inline-flex h-9 w-9 items-center justify-center rounded-md text-muted hover:bg-hover hover:text-down" aria-label="Delete alert" onClick={() => api.getState().setPrefs({ alerts: api.getState().prefs.alerts.filter((x) => x.id !== a.id) })}>
                  <IconTrash size={18} />
                </button>
              </li>
            ))}
          </ul>
        </div>
      </div>
    </Modal>
  );
}
