import { COMPARE_COLORS } from './compare-colors';
import type { ReactNode, JSX } from 'react';
import { formatCompact, formatCountdown, formatPercent, formatPrice, TimeZoneResolver, type Bar } from '@nova-charts/core';
import { marketStatus, type MarketStatus, type SymbolInfo } from '@nova-charts/data';
import { useEffect, useState } from 'react';
import { IconClose, IconEye, IconEyeOff, IconSettings } from '../icons';
import { Tip } from '../primitives';
import { useTerminal } from '../state/store';
import { cn } from '../utils';
import * as Tooltip from '@radix-ui/react-tooltip';

const STATUS_COLOR: Record<MarketStatus, string> = {
  open: 'var(--nv-success)',
  pre: 'var(--nv-warning)',
  post: 'var(--nv-warning)',
  closed: 'var(--nv-text-muted)',
  holiday: 'var(--nv-text-muted)',
  '24x7': 'var(--nv-success)',
};

const STATUS_SENTENCE: Record<MarketStatus, string> = {
  open: 'The market is open.',
  pre: 'Pre-market trading is on.',
  post: 'Post-market trading is on.',
  closed: 'The market is closed.',
  holiday: 'The market is closed for a holiday.',
  '24x7': 'This market trades around the clock, every day.',
};

const hhmm = (min: number): string => `${String(Math.floor(min / 60) % 24).padStart(2, '0')}:${String(min % 60).padStart(2, '0')}`;

/** Today's session as a bar: the trading window highlighted, a tick at the exchange's current time. */
function SessionBar({ info, localMinute, color }: { info: SymbolInfo; localMinute: number; color: string }): JSX.Element | null {
  const s = info.session;
  if (s.kind !== 'weekly') return null;
  const ext = info.extendedSession;
  const seg = (a: number, b: number, strong: boolean, key: string): JSX.Element => (
    <span key={key} className="absolute inset-y-0 rounded-full" style={{ left: `${(a / 1440) * 100}%`, width: `${((b - a) / 1440) * 100}%`, background: color, opacity: strong ? 1 : 0.35 }} />
  );
  return (
    <div className="pt-1">
      <div className="relative h-1.5 rounded-full bg-hover">
        {ext?.pre && seg(ext.pre[0], ext.pre[1], false, 'pre')}
        {seg(s.open, s.close, true, 'main')}
        {ext?.post && seg(ext.post[0], ext.post[1], false, 'post')}
        <span className="absolute -top-1 h-3.5 w-0.5 rounded-full bg-fg" style={{ left: `${(localMinute / 1440) * 100}%` }} aria-hidden="true" />
      </div>
      <div className="mt-1 flex justify-between text-[12px] text-muted tabular-nums">
        <span>{hhmm(s.open)}</span>
        <span>{hhmm(s.close)}</span>
      </div>
    </div>
  );
}

function MarketStatusPill({ info }: { info: SymbolInfo }): JSX.Element {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const st = marketStatus(info, now);
  const local = new TimeZoneResolver(st.timezone).toLocal(now);
  const exchangeTime = new Date(local).toISOString().slice(11, 19);
  const localMinute = Math.floor((local % 86_400_000) / 60_000);
  const color = STATUS_COLOR[st.status];
  const until =
    st.nextChange !== null && st.nextStatus
      ? `${st.nextStatus === 'open' ? 'Opens' : st.nextStatus === 'pre' ? 'Pre-market starts' : st.nextStatus === 'post' ? 'Post-market starts' : 'Closes'} in ${formatCountdown(st.nextChange - now)}.`
      : '';
  return (
    <Tooltip.Root delayDuration={150}>
      <Tooltip.Trigger asChild>
        {/* Just a status dot; the card explains it. */}
        <span className="pointer-events-auto inline-flex h-6 w-6 cursor-default items-center justify-center rounded-full hover:bg-hover" data-testid="market-status" role="img" tabIndex={0} aria-label={`Market status: ${st.label}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: color, boxShadow: `0 0 0 3px color-mix(in srgb, ${color} 22%, transparent)` }} aria-hidden="true" />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="bottom" align="start" sideOffset={6} collisionPadding={8} className="nv-menu z-[70] w-80 space-y-2 p-4 text-[14px]" data-testid="market-status-card">
          <div className="flex items-center gap-2 text-[16px] font-semibold" style={{ color }}>
            <span className="h-2.5 w-2.5 rounded-full" style={{ background: color }} aria-hidden="true" />
            {st.label}
          </div>
          <p className="leading-6">
            {STATUS_SENTENCE[st.status]} {until}
          </p>
          <SessionBar info={info} localMinute={localMinute} color={color} />
          <div className="space-y-1 border-t border-line pt-2 text-[13px]">
            <div className="flex justify-between gap-3">
              <span className="text-muted">Hours</span>
              <span className="text-right">{st.schedule}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Exchange time</span>
              <span className="tabular-nums">{exchangeTime}</span>
            </div>
            <div className="flex justify-between">
              <span className="text-muted">Time zone</span>
              <span>{st.timezone}</span>
            </div>
          </div>
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
  );
}

/** Volume as a legend row (like an indicator): value, hide/show and settings. */
export interface VolumeLegend {
  visible: boolean;
  value: number | null;
  up: boolean;
  onToggle(): void;
  onSettings(): void;
}

function VolumeRow({ v }: { v: VolumeLegend }): JSX.Element {
  const btn = 'inline-flex h-7 w-7 items-center justify-center rounded-sm text-muted hover:bg-hover hover:text-fg';
  return (
    <div className="nv-veil group pointer-events-auto flex items-center gap-1.5 self-start rounded-sm px-1 text-[14px] leading-6 hover:bg-surface" data-testid="volume-legend" data-hidden={!v.visible || undefined}>
      <span className={v.visible ? 'text-fg' : 'text-muted/70'}>Volume</span>
      {v.visible && v.value !== null && Number.isFinite(v.value) && <span className={cn('tabular-nums', v.up ? 'text-up' : 'text-down')}>{formatCompact(v.value)}</span>}
      <span className={cn('items-center', v.visible ? 'hidden group-focus-within:flex group-hover:flex' : 'flex')}>
        <Tip label={v.visible ? 'Hide volume' : 'Show volume'}>
          <button type="button" className={btn} aria-label={v.visible ? 'Hide volume' : 'Show volume'} onClick={v.onToggle} data-testid="volume-toggle">
            {v.visible ? <IconEye size={18} /> : <IconEyeOff size={18} />}
          </button>
        </Tip>
        {v.visible && (
          <Tip label="Settings">
            <button type="button" className={btn} aria-label="Volume settings" onClick={v.onSettings}>
              <IconSettings size={18} />
            </button>
          </Tip>
        )}
      </span>
    </div>
  );
}

export interface ChartHeaderProps {
  /** Extra rows under the symbol line (indicator legends). */
  extra?: ReactNode;
  info: SymbolInfo | null;
  interval: string;
  bar: Bar | null;
  prevClose: number | null;
  compare: string[];
  onSymbolClick(): void;
  onRemoveCompare(symbol: string): void;
  /** Volume legend row (null: the symbol has no volume). */
  volume?: VolumeLegend | null;
}

export function ChartHeader({ info, interval, bar, prevClose, compare, onSymbolClick, onRemoveCompare, extra, volume }: ChartHeaderProps): JSX.Element | null {
  const phone = useTerminal((s) => s.compact);
  // Until the user picks one, phones get the short price line: it has to share the space with the candles.
  const [picked, setCompact] = useState<boolean | null>(null);
  const compact = picked ?? phone;
  if (!info) return null;
  const prec = info.pricePrecision;
  const f = (v: number): string => formatPrice(v, prec);
  const up = bar ? bar.close >= bar.open : true;
  const col = up ? 'text-up' : 'text-down';
  const change = bar && prevClose !== null ? bar.close - prevClose : null;
  return (
    <div className="nv-halo pointer-events-none absolute left-2 top-1.5 z-[1] flex max-w-[calc(100%-90px)] flex-col gap-0.5 text-[15px] leading-6" data-testid="chart-header">
      <div className="nv-veil flex min-w-0 max-w-full items-center gap-x-1.5 self-start rounded-sm [&>*]:shrink-0">
        <button
          type="button"
          onClick={onSymbolClick}
          className="pointer-events-auto rounded-sm px-1 text-[17px] font-semibold tracking-tight text-fg hover:bg-hover"
          aria-label={`Change symbol (currently ${info.ticker})`}
        >
          {info.ticker}
        </button>
        {!phone && (
          <>
            <span className="min-w-0 !shrink truncate text-fg/80">{info.description}</span>
            <span className="text-muted">·</span>
          </>
        )}
        <span className="text-fg/80">{interval}</span>
        <span className="text-muted">·</span>
        <span className="text-fg/80">{info.exchange}</span>
        <MarketStatusPill info={info} />
      </div>
      {bar && (
        <button
          type="button"
          className="nv-veil pointer-events-auto flex flex-wrap items-center gap-x-2.5 self-start rounded-sm px-1 text-left text-[14px] tabular-nums hover:bg-hover"
          onClick={() => setCompact(!compact)}
          aria-label={compact ? 'Show full price line' : 'Show compact price line'}
          data-testid="ohlc-line"
        >
          {!compact && (
            <>
              <span className="text-muted">O<span className={cn('ml-1', col)}>{f(bar.open)}</span></span>
              <span className="text-muted">H<span className={cn('ml-1', col)}>{f(bar.high)}</span></span>
              <span className="text-muted">L<span className={cn('ml-1', col)}>{f(bar.low)}</span></span>
            </>
          )}
          <span className="text-muted">C<span className={cn('ml-1', col)}>{f(bar.close)}</span></span>
          {change !== null && prevClose ? (
            <span className={change >= 0 ? 'text-up' : 'text-down'}>
              {change >= 0 ? '+' : ''}
              {f(change)} ({formatPercent((change / prevClose) * 100)})
            </span>
          ) : null}
        </button>
      )}
      {compare.length > 0 && (
        <div className="flex flex-wrap gap-1">
          {compare.map((s, i) => (
            <span key={s} className="pointer-events-auto inline-flex items-center gap-1 rounded-sm border border-line bg-surface/80 pl-1.5 text-[13px]">
              <span className="h-2 w-2 rounded-full" style={{ background: COMPARE_COLORS[i % COMPARE_COLORS.length] }} />
              {s.split(':')[1] ?? s}
              <Tip label={`Remove ${s}`}>
                <button type="button" className="inline-flex h-7 w-7 items-center justify-center text-muted hover:text-fg" onClick={() => onRemoveCompare(s)} aria-label={`Remove ${s}`}>
                  <IconClose size={14} />
                </button>
              </Tip>
            </span>
          ))}
        </div>
      )}
      {volume && <VolumeRow v={volume} />}
      {extra}
    </div>
  );
}
