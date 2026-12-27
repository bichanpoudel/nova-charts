import { alertHit, CONDITION_LABEL, type PriceAlert } from './alerts-logic';
import type { DataAdapter, SymbolInfo } from '@nova-charts/data';
import { useEffect, useRef } from 'react';
import { useTerminal, useTerminalApi } from './state/store';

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
