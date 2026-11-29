import { BRAND } from './brand';
import { createChart, type Chart, type ChartOptionsInput } from './chart/chart';

/**
 * Register a `<nova-chart>` custom element (tag configurable via BRAND).
 * Attributes: `theme` ("dark" | "light"), `time-zone`, `interval`.
 * Use the `chart` property for the full API.
 *
 * ```html
 * <nova-chart theme="light" style="height:400px"></nova-chart>
 * <script type="module">
 *   import { defineChartElement } from '@nova-charts/core';
 *   defineChartElement();
 *   const el = document.querySelector('nova-chart');
 *   el.chart.addSeries('candles').setData(bars);
 * </script>
 * ```
 */
export function defineChartElement(tag: string = BRAND.elementTag): void {
  if (typeof customElements === 'undefined' || customElements.get(tag)) return;

  class ChartElement extends HTMLElement {
    static get observedAttributes(): string[] {
      return ['theme', 'time-zone', 'interval'];
    }
    private _chart: Chart | null = null;
    /** Options applied on connect; can be set before the element is attached. */
    options: ChartOptionsInput = {};

    get chart(): Chart {
      if (!this._chart) this.mount();
      return this._chart as Chart;
    }

    connectedCallback(): void {
      if (!this.style.display) this.style.display = 'block';
      this.mount();
    }

    disconnectedCallback(): void {
      this._chart?.destroy();
      this._chart = null;
    }

    attributeChangedCallback(name: string, _old: string | null, value: string | null): void {
      if (!this._chart || value === null) return;
      if (name === 'theme' && (value === 'dark' || value === 'light')) this._chart.setTheme(value);
      if (name === 'time-zone') this._chart.applyOptions({ timeZone: value });
      if (name === 'interval') this._chart.applyOptions({ interval: value });
    }

    private mount(): void {
      if (this._chart) return;
      const theme = this.getAttribute('theme');
      const tz = this.getAttribute('time-zone');
      const interval = this.getAttribute('interval');
      this._chart = createChart(this, {
        ...this.options,
        ...(theme === 'dark' || theme === 'light' ? { theme } : {}),
        ...(tz ? { timeZone: tz } : {}),
        ...(interval ? { interval } : {}),
      });
    }
  }

  customElements.define(tag, ChartElement);
}
