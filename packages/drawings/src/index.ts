import { registerTool } from './registry';
import { FIB_TOOLS } from './tools/fib';
import { FORECAST_TOOLS, MEASURE_TOOLS } from './tools/forecast';
import { LINE_TOOLS, PITCHFORK_TOOLS } from './tools/lines';
import { PATTERN_TOOLS } from './tools/patterns';
import { ANNOTATION_TOOLS, CURSOR_TOOLS, SHAPE_TOOLS, STICKER_TOOLS } from './tools/shapes';
import type { ToolDefinition } from './types';

/** Risk-reward and position-size calculators reuse the position tool with calculator defaults. */
function alias(base: ToolDefinition, type: string, label: string, icon: string): ToolDefinition {
  return { ...base, type, label, icon, category: 'smart', group: 'Calculators' };
}

const long = FORECAST_TOOLS.find((t) => t.type === 'long-position')!;

export const BUILT_IN_TOOLS: ToolDefinition[] = [
  ...CURSOR_TOOLS,
  ...LINE_TOOLS,
  ...PITCHFORK_TOOLS,
  ...FIB_TOOLS,
  ...PATTERN_TOOLS,
  ...FORECAST_TOOLS,
  ...MEASURE_TOOLS,
  ...SHAPE_TOOLS,
  ...ANNOTATION_TOOLS,
  ...STICKER_TOOLS,
  alias(long, 'risk-reward', 'Risk-reward calculator', 'M4 12h16M7 5v14M17 8l3 4-3 4'),
  alias(long, 'position-size', 'Position-size calculator', 'M5 4h14v16H5zM8 8h8M8 12h2M12 12h2M16 12h.01M8 16h2M12 16h2'),
];

let registered = false;
/** Register all built-in tools (idempotent). */
export function registerBuiltInTools(): void {
  if (registered) return;
  registered = true;
  for (const t of BUILT_IN_TOOLS) registerTool(t);
}

export * from './types';
export * from './registry';
export * from './geometry';
export { DrawingManager, measureText, newDrawingId, stretchStroke, type DrawingEvents, type DrawingManagerOptions, type MagnetMode, type CursorMode } from './manager';
export * from './smart';
export { volumeProfile, anchoredVwap, simulatePosition, positionQuantity, reversePosition, type VolumeProfile, type TradeOutcome } from './tools/forecast';
export { regression } from './tools/lines';
export { FIB_RETRACEMENT, FIB_EXTENSION, alpha } from './tools/common';
