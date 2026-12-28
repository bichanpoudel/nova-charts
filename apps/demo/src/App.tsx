import type { Bar, Chart } from '@nova-charts/core';
import { MockAdapter, type DataAdapter, type GetBarsOptions, type SubscribeOptions, type SymbolInfo } from '@nova-charts/data';
import { activeChart, chartRegistry, indicatorRegistry, Terminal, type TerminalApi } from '@nova-charts/ui';
import type { IndicatorManager } from '@nova-charts/indicators';
import { useMemo, type JSX } from 'react';
import { runBenchmark, type BenchMode, type BenchResult } from './bench';

const params = new URLSearchParams(location.search);

declare global {
  interface Window {
    __nova?: {
      readonly chart: Chart;
      readonly ready: boolean;
      api: TerminalApi;
      /** The data source, so tests can make it slow or failing. */
      adapter: DataAdapter;
      readonly indicators: IndicatorManager | undefined;
      runBenchmark: (mode?: BenchMode, durationMs?: number) => Promise<BenchResult>;
    };
  }
}

/**
 * Demo/test wrapper around the mock adapter:
 *   ?bars=N  loads exactly N bars (benchmarks), ?live=0 disables streaming.
 */
class DemoAdapter implements DataAdapter {
  readonly id = 'demo';
  readonly name = 'Simulated data';
  private readonly inner = new MockAdapter({ tickMs: 400 });
  private readonly bars = params.get('bars') ? Number(params.get('bars')) : null;
  private readonly live = params.get('live') !== '0';
  searchSymbols = this.inner.searchSymbols.bind(this.inner);
  resolveSymbol = this.inner.resolveSymbol.bind(this.inner);
  getExchanges = this.inner.getExchanges.bind(this.inner);
  getEvents = this.inner.getEvents.bind(this.inner);
  getBars(s: SymbolInfo, interval: string, from: number, to: number, o: GetBarsOptions = {}) {
    // A range or go-to-date request may ask for more than the fixed size.
    const countBack = this.bars !== null ? Math.max(this.bars, o.countBack ?? 0) : o.countBack;
    return this.inner.getBars(s, interval, from, to, { ...o, ...(countBack !== undefined ? { countBack } : {}) });
  }
  subscribe(s: SymbolInfo, interval: string, onBar: (b: Bar) => void, o?: SubscribeOptions): string {
    return this.live ? this.inner.subscribe(s, interval, onBar, o) : 'off';
  }
  unsubscribe(id: string): void {
    if (id !== 'off') this.inner.unsubscribe(id);
  }
}

export function App(): JSX.Element {
  const adapter = useMemo(() => new DemoAdapter(), []);
  const onReady = (api: TerminalApi): void => {
    const current = (): Chart | undefined => chartRegistry.get(activeChart(api.getState()).id);
    window.__nova = {
      get chart() {
        const c = current();
        if (!c) throw new Error('No active chart yet');
        return c;
      },
      get ready() {
        const c = current();
        return !!c && (c.mainSeries()?.store.length ?? 0) > 0 && !document.querySelector('[data-testid="chart-loading"]');
      },
      api,
      adapter,
      get indicators() {
        return indicatorRegistry.get(activeChart(api.getState()).id);
      },
      runBenchmark: (m, d) => runBenchmark(current() as Chart, m, d),
    };
  };
  return <Terminal adapter={adapter} initialSymbol="NOVX:BTCUSD" initialInterval="1m" onReady={onReady} />;
}
