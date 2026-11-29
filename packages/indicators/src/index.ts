import { OVERLAYS } from './library/overlays';
import { PANES } from './library/panes';
import { registerIndicator } from './registry';
import type { IndicatorDefinition } from './types';

export const BUILT_IN_INDICATORS: IndicatorDefinition[] = [...OVERLAYS, ...PANES];

let registered = false;
/** Register every built-in indicator (idempotent). */
export function registerBuiltInIndicators(): void {
  if (registered) return;
  registered = true;
  for (const d of BUILT_IN_INDICATORS) registerIndicator(d);
}

export * from './types';
export * from './registry';
export * as ta from './math';
export { IndicatorManager, computeIndicator, resolveInputs, indicatorTitle, type IndicatorLegendRow, type IndicatorManagerOptions } from './manager';
