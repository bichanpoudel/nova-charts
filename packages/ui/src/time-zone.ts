import type { SymbolInfo } from '@nova-charts/data';

export function resolveDisplayZone(zone: string, info: SymbolInfo | null): string {
  if (zone === 'exchange') return info?.timezone ?? 'UTC';
  return zone;
}
