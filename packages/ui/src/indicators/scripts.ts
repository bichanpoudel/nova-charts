import { getIndicator, registerIndicator, unregisterIndicator } from '@nova-charts/indicators';
import { compile, papayaIndicator } from '@nova-charts/papaya';
import { useEffect } from 'react';
import { useTerminal } from '../state/store';

const sources = new Map<string, string>();

/** Compile and register a script-backed indicator type. Returns an error message, or null. */
export function ensureScriptIndicator(type: string, source: string): string | null {
  if (sources.get(type) === source && getIndicator(type)) return null;
  try {
    const def = papayaIndicator(type, source, compile(source));
    // Record first: registering notifies listeners, which call back into this function.
    sources.set(type, source);
    registerIndicator(def);
    return null;
  } catch (e) {
    return e instanceof Error ? e.message : String(e);
  }
}

export const scriptType = (id: string): string => `papaya:${id}`;

/** Keep the user's saved scripts registered (they appear under "Papaya scripts" in the indicators dialog). */
export function useScriptRegistry(): void {
  const scripts = useTerminal((s) => s.prefs.scripts);
  useEffect(() => {
    const keep = new Set<string>();
    for (const sc of scripts ?? []) {
      keep.add(scriptType(sc.id));
      ensureScriptIndicator(scriptType(sc.id), sc.source);
    }
    for (const t of [...sources.keys()]) {
      if (!keep.has(t)) {
        sources.delete(t);
        unregisterIndicator(t);
      }
    }
  }, [scripts]);
}
