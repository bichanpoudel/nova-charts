import type { IndicatorCategory, IndicatorDefinition } from './types';

const registry = new Map<string, IndicatorDefinition>();
const listeners = new Set<() => void>();

/** Add or replace an indicator definition. */
export function registerIndicator(def: IndicatorDefinition): void {
  registry.set(def.id, def);
  for (const l of listeners) l();
}
export function unregisterIndicator(id: string): void {
  registry.delete(id);
  for (const l of listeners) l();
}
export function getIndicator(id: string): IndicatorDefinition | undefined {
  return registry.get(id);
}
export function allIndicators(): IndicatorDefinition[] {
  return [...registry.values()];
}
export function indicatorsIn(category: IndicatorCategory): IndicatorDefinition[] {
  return allIndicators().filter((d) => d.category === category);
}
export function onIndicatorsChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
/** Case-insensitive search over id, name and short name. */
export function searchIndicators(q: string): IndicatorDefinition[] {
  const s = q.trim().toLowerCase();
  if (!s) return allIndicators();
  return allIndicators().filter((d) => d.id.includes(s) || d.name.toLowerCase().includes(s) || d.short.toLowerCase().includes(s));
}
