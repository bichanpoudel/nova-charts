import type { ToolCategoryId, ToolDefinition } from './types';

const tools = new Map<string, ToolDefinition>();
const listeners = new Set<() => void>();

/** Plugin API: register (or replace) a drawing tool. */
export function registerTool(def: ToolDefinition): void {
  tools.set(def.type, def);
  for (const l of listeners) l();
}

export function unregisterTool(type: string): void {
  tools.delete(type);
  for (const l of listeners) l();
}

export function getTool(type: string): ToolDefinition | undefined {
  return tools.get(type);
}

export function allTools(): ToolDefinition[] {
  return [...tools.values()];
}

export function toolsIn(category: ToolCategoryId): ToolDefinition[] {
  return allTools().filter((t) => t.category === category);
}

export function onToolsChange(l: () => void): () => void {
  listeners.add(l);
  return () => listeners.delete(l);
}
