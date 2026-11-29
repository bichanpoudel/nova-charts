/**
 * Single source of truth for product naming.
 * Rename the product by editing this object (and the npm scope, if desired).
 * Nothing in the engine renders a logo, watermark or backlink.
 */
export const BRAND = {
  name: 'Nova Charts',
  shortName: 'Nova',
  /** Custom element tag used by `defineChartElement()`. */
  elementTag: 'nova-chart',
  /** Prefix for storage keys (layouts, settings). */
  storagePrefix: 'nova-charts',
  /** CSS class prefix for DOM created by the engine. */
  cssPrefix: 'nova',
  version: '1.0.0',
  /** Project home, used by the optional attribution link. */
  homepage: 'https://github.com/bichanpoudel/nova-charts',
  license: 'MIT',
} as const;

export type Brand = typeof BRAND;
