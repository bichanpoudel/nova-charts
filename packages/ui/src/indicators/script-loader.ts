import type { IndicatorInstance } from '@nova-charts/indicators';
import { useEffect } from 'react';
import { useTerminal } from '../state/store';
import type { SavedScript } from '../state/types';
import type * as scriptsModule from './scripts';

/**
 * Light front for `scripts.ts`: the Papaya compiler is only downloaded once a script is saved or on
 * a chart. Registering a script then notifies `onIndicatorsChange`, which draws it on the charts.
 */
type Scripts = Pick<typeof scriptsModule, 'ensureScriptIndicator' | 'registerSavedScripts'>;
let scripts: Scripts | null = null;
let pending: Promise<Scripts> | null = null;

const RETRY_MS = 4000;

/** The compiler module; keeps trying while the network is down, so scripts appear once it is back. */
function load(): Promise<Scripts> {
  pending ??= import('./scripts').then(
    (m) => (scripts = m),
    async (e: unknown) => {
      console.warn('Papaya Script did not load, trying again shortly', e);
      await new Promise((r) => setTimeout(r, RETRY_MS));
      pending = null;
      return load();
    },
  );
  return pending;
}

/** Register the scripts these indicators use: now when the compiler is loaded, otherwise once it is. */
export function ensureScripts(list: readonly IndicatorInstance[]): void {
  const used = list.filter((i) => i.source !== undefined && i.type.startsWith('papaya:'));
  if (!used.length) return;
  const run = (m: Scripts): void => {
    for (const i of used) m.ensureScriptIndicator(i.type, i.source!);
  };
  if (scripts) run(scripts);
  else void load().then(run);
}

let saved: readonly SavedScript[] = [];

/** Keep the user's saved scripts registered (they appear under "Papaya scripts" in the indicators dialog). */
export function useScriptRegistry(): void {
  const list = useTerminal((s) => s.prefs.scripts);
  useEffect(() => {
    saved = list ?? [];
    if (scripts) scripts.registerSavedScripts(saved);
    // By the time it loads the list may have changed again: use the latest.
    else if (saved.length) void load().then((m) => m.registerSavedScripts(saved));
  }, [list]);
}
