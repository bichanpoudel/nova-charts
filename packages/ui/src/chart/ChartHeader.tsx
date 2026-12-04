import type { ReactNode } from 'react';
import { formatCompact, formatCountdown, formatPercent, formatPrice, TimeZoneResolver, type Bar } from '@nova-charts/core';
import { marketStatus, type MarketStatus, type SymbolInfo } from '@nova-charts/data';
import { useEffect, useState } from 'react';
import { IconClose } from '../icons';
import { cn, Tip } from '../primitives';
import * as Tooltip from '@radix-ui/react-tooltip';

const STATUS_COLOR: Record<MarketStatus, string> = {
  open: 'var(--nv-success)',
  pre: 'var(--nv-warning)',
  post: 'var(--nv-warning)',
  closed: 'var(--nv-text-muted)',
  holiday: 'var(--nv-text-muted)',
  '24x7': 'var(--nv-success)',
};

function MarketStatusPill({ info }: { info: SymbolInfo }): JSX.Element {
  const [now, setNow] = useState(() => Date.now());
  useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(id);
  }, []);
  const st = marketStatus(info, now);
  const local = new TimeZoneResolver(st.timezone).toLocal(now);
  const exchangeTime = new Date(local).toISOString().slice(11, 19);
  return (
    <Tooltip.Root delayDuration={200}>
      <Tooltip.Trigger asChild>
        {/* Just a status dot; the label, hours and countdown are in the tooltip. */}
        <span className="pointer-events-auto inline-flex h-6 w-6 cursor-default items-center justify-center rounded-full hover:bg-hover" data-testid="market-status" tabIndex={0} aria-label={`Market status: ${st.label}`}>
          <span className="h-2 w-2 rounded-full" style={{ background: STATUS_COLOR[st.status], boxShadow: `0 0 0 3px color-mix(in srgb, ${STATUS_COLOR[st.status]} 22%, transparent)` }} aria-hidden="true" />
        </span>
      </Tooltip.Trigger>
      <Tooltip.Portal>
        <Tooltip.Content side="bottom" align="start" sideOffset={6} className="nv-menu z-[70] w-72 space-y-1.5 p-3 text-[14px]">
          <div className="font-semibold">{st.label}</div>
          <div className="text-muted">{st.schedule}</div>
          <div className="flex justify-between">
            <span className="text-muted">Exchange time</span>
            <span className="font-mono">{exchangeTime}</span>
          </div>
          <div className="flex justify-between">
            <span className="text-muted">Time zone</span>
            <span>{st.timezone}</span>
          </div>
          {st.nextChange !== null && st.nextStatus && (
            <div className="flex justify-between">
              <span className="text-muted">Until {st.nextStatus === 'open' ? 'open' : st.nextStatus === 'pre' ? 'pre-market' : st.nextStatus === 'post' ? 'post-market' : 'close'}</span>
              <span className="font-mono">{formatCountdown(st.nextChange - now)}</span>
            </div>
          )}
        </Tooltip.Content>
      </Tooltip.Portal>
    </Tooltip.Root>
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
}

export function ChartHeader({ info, interval, bar, prevClose, compare, onSymbolClick, onRemoveCompare, extra }: ChartHeaderProps): JSX.Element | null {
  const [compact, setCompact] = useState(false);
  if (!info) return null;
  const prec = info.pricePrecision;
  const f = (v: number): string => formatPrice(v, prec);
  const up = bar ? bar.close >= bar.open : true;
  const col = up ? 'text-up' : 'text-down';
  const change = bar && prevClose !== null ? bar.close - prevClose : null;
  return (
    <div className="pointer-events-none absolute left-2 top-1.5 z-[1] flex max-w-[calc(100%-90px)] flex-col gap-0.5 text-[15px] leading-6" data-testid="chart-header">
      <div className="flex flex-wrap items-center gap-x-1.5">
        <button
          type="button"
          onClick={onSymbolClick}
          className="pointer-events-auto rounded-sm px-1 text-[17px] font-semibold tracking-tight text-fg hover:bg-hover"
          aria-label={`Change symbol (currently ${info.ticker})`}
        >
          {info.ticker}
        </button>
        <span className="truncate text-fg/80">{info.description}</span>
        <span className="text-muted">·</span>
        <span className="text-fg/80">{interval}</span>
        <span className="text-muted">·</span>
        <span className="text-fg/80">{info.exchange}</span>
        <MarketStatusPill info={info} />
      </div>
      {bar && (
        <button
          type="button"
          className="pointer-events-auto flex flex-wrap items-center gap-x-2.5 self-start rounded-sm px-1 text-left text-[14px] tabular-nums hover:bg-hover/60"
          onClick={() => setCompact((c) => !c)}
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
          {!compact && info.hasVolume && Number.isFinite(bar.volume ?? NaN) && (
            <span className="text-muted">Vol<span className={cn('ml-1', col)}>{formatCompact(bar.volume ?? 0)}</span></span>
          )}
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
      {extra}
    </div>
  );
}

export const COMPARE_COLORS = ['#F2B84B', '#4BB3F2', '#E26BD8', '#7BD46A', '#F2784B', '#9AA7FF'];
