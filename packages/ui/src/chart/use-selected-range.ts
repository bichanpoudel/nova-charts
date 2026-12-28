import { useEffect, useRef, useState } from 'react';
import { useTerminal, type RangeId } from '../state/store';
import type { ChartSlot } from '../state/types';
import { rangeInfo } from './ranges';
import { chartRegistry } from './registry';

/** A view change this soon after input on the chart was made by the user. */
const INPUT_WINDOW = 400;

/** The date range preset the chart still shows: cleared once the user pans, zooms, or changes the symbol or interval. */
export function useSelectedRange(slot: ChartSlot): RangeId | null {
  const request = useTerminal((s) => s.rangeRequest);
  const dateNonce = useTerminal((s) => (s.dateRequest?.chartId === slot.id ? s.dateRequest.nonce : 0));
  const [left, setLeft] = useState(0);
  const nonce = request?.chartId === slot.id ? request.nonce : 0;

  const seen = useRef({ id: slot.id, symbol: slot.symbol });
  useEffect(() => {
    if (seen.current.id === slot.id && seen.current.symbol !== slot.symbol) setLeft(nonce);
    seen.current = { id: slot.id, symbol: slot.symbol };
  }, [slot.id, slot.symbol, nonce]);

  // Once the range's interval was on screen, another one ends it: coming back shows the default view.
  const reached = useRef(0);
  const range = request?.range;
  useEffect(() => {
    if (!nonce || !range) return;
    if (rangeInfo(range).interval === slot.interval) reached.current = nonce;
    else if (reached.current === nonce) setLeft(nonce);
  }, [nonce, range, slot.interval]);

  useEffect(() => {
    if (!nonce) return;
    let lastInput = -Infinity;
    const onInput = (e: Event): void => {
      if (e instanceof PointerEvent && e.type === 'pointermove' && e.buttons === 0) return;
      if ((e.target as Element | null)?.closest?.('.nova-chart')) lastInput = performance.now();
    };
    const types = ['wheel', 'pointerdown', 'pointermove', 'keydown'] as const;
    for (const t of types) window.addEventListener(t, onInput, { capture: true, passive: true });
    let off: (() => void) | undefined;
    const attach = (): void => {
      off?.();
      off = chartRegistry.get(slot.id)?.on('visibleRangeChange', () => {
        if (performance.now() - lastInput < INPUT_WINDOW) setLeft(nonce);
      });
    };
    attach();
    const unsubscribe = chartRegistry.subscribe(attach);
    return () => {
      for (const t of types) window.removeEventListener(t, onInput, { capture: true });
      off?.();
      unsubscribe();
    };
  }, [nonce, slot.id]);

  if (!request || !nonce || left === nonce || dateNonce > nonce) return null;
  return rangeInfo(request.range).interval === slot.interval ? request.range : null;
}
