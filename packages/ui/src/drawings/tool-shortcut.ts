import { type ToolDefinition } from '@nova-charts/drawings';

/** Effective shortcut for a tool (user override wins; '' disables). */
export function toolShortcut(def: ToolDefinition, overrides: Record<string, string>): string | undefined {
  const o = overrides[def.type];
  if (o !== undefined) return o || undefined;
  return def.shortcut;
}
