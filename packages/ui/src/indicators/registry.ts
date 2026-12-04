import { type IndicatorManager } from '@nova-charts/indicators';

/** Indicator managers by chart slot id (automation, tests). */
export const managers = new Map<string, IndicatorManager>();

export const indicatorRegistry = {
  get: (id: string | undefined): IndicatorManager | undefined => (id ? managers.get(id) : undefined),
};
