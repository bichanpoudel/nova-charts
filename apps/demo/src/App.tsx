import {
  BRAND,
  COMMON_TIME_ZONES,
  SERIES_TYPES,
  type Chart,
  type CrosshairMode,
  type PriceScaleMode,
  type Series,
  type SeriesType,
  type ThemeMode,
} from '@nova-charts/core';
import { MOCK_SYMBOLS, MockAdapter } from '@nova-charts/data';
import { NovaChart } from '@nova-charts/ui';
import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState, type ReactNode } from 'react';
import { runBenchmark, type BenchMode, type BenchResult } from './bench';
import { applyUiTokens } from './tokens-css';

const INTERVALS = ['1s', '1m', '5m', '15m', '1h', '4h', '1D', '1W', '1M'];
const BAR_COUNTS = [1_000, 10_000, 100_000, 200_000];
const SERIES_LABELS: Record<SeriesType, string> = {
  candles: 'Candles',
  'hollow-candles': 'Hollow candles',
  bars: 'Bars (OHLC)',
  'high-low': 'High-low',
  line: 'Line',
  'line-markers': 'Line with markers',
  'step-line': 'Step line',
  area: 'Area',
  baseline: 'Baseline',
  columns: 'Columns',
  volume: 'Volume',
};

const params = new URLSearchParams(location.search);

declare global {
  interface Window {
    __nova?: {
      chart: Chart;
      ready: boolean;
      runBenchmark: (mode?: BenchMode, durationMs?: number) => Promise<BenchResult>;
    };
  }
}

export function App(): JSX.Element {
  const [theme, setTheme] = useState<ThemeMode>((params.get('theme') as ThemeMode) || 'dark');
  const [symbol, setSymbol] = useState(params.get('symbol') ?? 'NOVX:BTCUSD');
  const [interval, setInterval_] = useState(params.get('interval') ?? '1m');
  const [barCount, setBarCount] = useState(Number(params.get('bars') ?? 10_000));
  const [type, setType] = useState<SeriesType>((params.get('type') as SeriesType) || 'candles');
  const [mode, setMode] = useState<PriceScaleMode>('normal');
  const [inverted, setInverted] = useState(false);
  const [crosshair, setCrosshair] = useState<CrosshairMode>('magnet');
  const [timeZone, setTimeZone] = useState(params.get('tz') ?? 'UTC');
  const [showVolume, setShowVolume] = useState(true);
  const [live, setLive] = useState(params.get('live') !== '0');
  const [chart, setChart] = useState<Chart | null>(null);
  const [stats, setStats] = useState({ fps: 0, frameMs: 0, bars: 0 });
  const [bench, setBench] = useState<BenchResult | null>(null);
  const [benchRunning, setBenchRunning] = useState(false);
  const [autoScale, setAutoScale] = useState(true);
  const mainRef = useRef<Series | null>(null);
  const volRef = useRef<Series | null>(null);
  const adapter = useMemo(() => new MockAdapter({ tickMs: 400 }), []);
  // Creation-time options only; later changes go through the chart API in effects.
  // eslint-disable-next-line react-hooks/exhaustive-deps -- creation-time options only; later changes go through effects
  const initialOptions = useMemo(() => ({ theme, timeZone, crosshair: { mode: crosshair } }), []);

  useLayoutEffect(() => applyUiTokens(theme), [theme]);

  const onReady = useCallback((c: Chart) => {
    const main = c.addSeries(type, { title: '' });
    const vol = c.addSeries('volume', {}, { shareDataWith: main });
    mainRef.current = main;
    volRef.current = vol;
    setChart(c);
    c.on('visibleRangeChange', () => {
      const s = c.priceScale('right');
      setAutoScale(s.isAutoScale());
    });
    window.__nova = { chart: c, ready: false, runBenchmark: (m, d) => runBenchmark(c, m, d) };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- runs once on mount; type changes are applied by an effect
  }, []);

  // Load data whenever the symbol, interval or size changes.
  useEffect(() => {
    if (!chart || !mainRef.current) return;
    let cancelled = false;
    let sub: string | null = null;
    (async () => {
      const info = await adapter.resolveSymbol(symbol);
      const now = Date.now();
      const { bars } = await adapter.getBars(info, interval, 0, now, { countBack: barCount, firstRequest: true });
      if (cancelled) return;
      chart.applyOptions({
        interval,
        legend: { title: info.ticker, subtitle: `${interval} · ${info.exchange}` },
        ariaLabel: `${info.name} ${interval} chart`,
      });
      mainRef.current!.applyOptions({ precision: info.pricePrecision, title: info.ticker });
      mainRef.current!.setData(bars);
      chart.timeScale().reset();
      if (window.__nova) window.__nova.ready = true;
      if (live) sub = adapter.subscribe(info, interval, (bar) => mainRef.current?.update(bar));
    })();
    return () => {
      cancelled = true;
      if (sub) adapter.unsubscribe(sub);
    };
  }, [chart, adapter, symbol, interval, barCount, live]);

  useEffect(() => mainRef.current?.setType(type), [type]);
  useEffect(() => chart?.setTheme(theme), [chart, theme]);
  useEffect(() => chart?.priceScale('right').setMode(mode), [chart, mode]);
  useEffect(() => chart?.priceScale('right').setInverted(inverted), [chart, inverted]);
  useEffect(() => chart?.applyOptions({ crosshair: { mode: crosshair } }), [chart, crosshair]);
  useEffect(() => chart?.applyOptions({ timeZone }), [chart, timeZone]);
  useEffect(() => volRef.current?.applyOptions({ visible: showVolume }), [showVolume]);

  // Perf HUD.
  useEffect(() => {
    if (!chart) return;
    let frames = chart.getStats().frames;
    let t = performance.now();
    const id = window.setInterval(() => {
      const s = chart.getStats();
      const now = performance.now();
      const fps = ((s.frames - frames) * 1000) / (now - t);
      frames = s.frames;
      t = now;
      setStats({ fps, frameMs: s.avgFrameMs, bars: s.visibleBars });
    }, 500);
    return () => window.clearInterval(id);
  }, [chart]);

  const doBench = async (m: BenchMode): Promise<void> => {
    if (!chart) return;
    setBenchRunning(true);
    const r = await runBenchmark(chart, m, 3000);
    setBench(r);
    setBenchRunning(false);
  };

  const screenshot = (): void => {
    if (!chart) return;
    const canvas = chart.takeScreenshot({ pixelRatio: Math.max(2, window.devicePixelRatio) });
    const a = document.createElement('a');
    a.download = `${symbol.replace(':', '_')}_${interval}.png`;
    a.href = canvas.toDataURL('image/png');
    a.click();
  };

  return (
    <div className="app">
      <header className="toolbar" role="toolbar" aria-label="Chart controls">
        <span className="brand">{BRAND.name}</span>
        <Select label="Symbol" value={symbol} onChange={setSymbol} options={MOCK_SYMBOLS.map((d) => [d.info.symbol, d.info.ticker])} />
        <Segmented label="Interval" value={interval} onChange={setInterval_} options={INTERVALS.map((i) => [i, i])} />
        <Select label="Bars" value={String(barCount)} onChange={(v) => setBarCount(Number(v))} options={BAR_COUNTS.map((n) => [String(n), n.toLocaleString()])} />
        <Select
          label="Chart type"
          value={type}
          onChange={(v) => setType(v as SeriesType)}
          options={SERIES_TYPES.filter((t) => t !== 'volume').map((t) => [t, SERIES_LABELS[t]])}
        />
        <div className="sep" />
        <Segmented
          label="Scale"
          value={mode}
          onChange={(v) => setMode(v as PriceScaleMode)}
          options={[
            ['normal', 'Lin'],
            ['log', 'Log'],
            ['percent', '%'],
            ['indexed', 'Idx'],
          ]}
        />
        <Toggle label="Invert" pressed={inverted} onChange={setInverted} />
        <Toggle
          label="Auto"
          pressed={autoScale}
          onChange={(v) => {
            setAutoScale(v);
            chart?.priceScale('right').setAutoScale(v);
          }}
        />
        <Select
          label="Crosshair"
          value={crosshair}
          onChange={(v) => setCrosshair(v as CrosshairMode)}
          options={[
            ['magnet', 'Magnet'],
            ['free', 'Free'],
            ['hidden', 'Hidden'],
          ]}
        />
        <Select label="Time zone" value={timeZone} onChange={setTimeZone} options={COMMON_TIME_ZONES.map((z) => [z, z])} />
        <Toggle label="Volume" pressed={showVolume} onChange={setShowVolume} />
        <Toggle label="Live" pressed={live} onChange={setLive} />
        <div className="sep" />
        <button className="btn" onClick={() => chart?.timeScale().fitContent()} title="Fit all data">
          Fit
        </button>
        <button className="btn" onClick={() => chart?.timeScale().reset()} title="Scroll to the latest bar">
          Realtime
        </button>
        <button className="btn icon" onClick={screenshot} aria-label="Download PNG screenshot" title="Screenshot">
          <CameraIcon />
        </button>
        <button
          className="btn icon"
          onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}
          aria-label={`Switch to ${theme === 'dark' ? 'light' : 'dark'} theme`}
          title="Toggle theme"
        >
          {theme === 'dark' ? <SunIcon /> : <MoonIcon />}
        </button>
      </header>
      <main className="chart-host">
        <NovaChart onReady={onReady} options={initialOptions} />
      </main>
      <footer className="statusbar" aria-live="polite">
        <span>
          {stats.fps.toFixed(0)} fps · frame {stats.frameMs.toFixed(2)} ms · {stats.bars.toLocaleString()} visible bars ·{' '}
          {barCount.toLocaleString()} loaded
        </span>
        <span className="bench">
          {(['pan', 'zoom', 'crosshair'] as const).map((m) => (
            <button key={m} className="btn small" disabled={benchRunning} onClick={() => void doBench(m)}>
              Bench {m}
            </button>
          ))}
          {bench && (
            <span className="bench-result">
              {bench.mode}: {bench.fps.toFixed(1)} fps, render avg {bench.avgRenderMs.toFixed(2)} ms / p95 {bench.p95RenderMs.toFixed(2)} ms ·{' '}
              {bench.visibleBars.toLocaleString()} bars
            </span>
          )}
        </span>
      </footer>
    </div>
  );
}

function Select(props: { label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]> }): JSX.Element {
  return (
    <label className="field">
      <span className="sr-only">{props.label}</span>
      <select value={props.value} onChange={(e) => props.onChange(e.target.value)} aria-label={props.label} title={props.label}>
        {props.options.map(([v, l]) => (
          <option key={v} value={v}>
            {l}
          </option>
        ))}
      </select>
    </label>
  );
}

function Segmented(props: { label: string; value: string; onChange: (v: string) => void; options: Array<[string, string]> }): JSX.Element {
  return (
    <div className="segmented" role="radiogroup" aria-label={props.label}>
      {props.options.map(([v, l]) => (
        <button key={v} role="radio" aria-checked={props.value === v} className={props.value === v ? 'on' : ''} onClick={() => props.onChange(v)}>
          {l}
        </button>
      ))}
    </div>
  );
}

function Toggle(props: { label: string; pressed: boolean; onChange: (v: boolean) => void }): JSX.Element {
  return (
    <button className={`btn toggle ${props.pressed ? 'on' : ''}`} aria-pressed={props.pressed} onClick={() => props.onChange(!props.pressed)}>
      {props.label}
    </button>
  );
}

// Original icon set: 24px grid, 1.5px stroke.
const Icon = ({ children }: { children: ReactNode }): JSX.Element => (
  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
    {children}
  </svg>
);
const SunIcon = (): JSX.Element => (
  <Icon>
    <circle cx="12" cy="12" r="4" />
    <path d="M12 2.5v2M12 19.5v2M2.5 12h2M19.5 12h2M5.3 5.3l1.4 1.4M17.3 17.3l1.4 1.4M5.3 18.7l1.4-1.4M17.3 6.7l1.4-1.4" />
  </Icon>
);
const MoonIcon = (): JSX.Element => (
  <Icon>
    <path d="M19.5 14.5A8 8 0 0 1 9.5 4.5a8 8 0 1 0 10 10Z" />
  </Icon>
);
const CameraIcon = (): JSX.Element => (
  <Icon>
    <path d="M4 8.5A1.5 1.5 0 0 1 5.5 7h2l1.5-2h6l1.5 2h2A1.5 1.5 0 0 1 20 8.5v9a1.5 1.5 0 0 1-1.5 1.5h-13A1.5 1.5 0 0 1 4 17.5Z" />
    <circle cx="12" cy="13" r="3.25" />
  </Icon>
);
