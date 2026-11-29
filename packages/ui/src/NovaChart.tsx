import { createChart, type Chart, type ChartOptionsInput } from '@nova-charts/core';
import { forwardRef, useEffect, useImperativeHandle, useRef, useState, type CSSProperties } from 'react';

export interface NovaChartProps {
  /** Options applied at creation; later changes are applied with `applyOptions`. */
  options?: ChartOptionsInput;
  /** Called once with the chart instance after mount. */
  onReady?: (chart: Chart) => void;
  className?: string;
  style?: CSSProperties;
}

/** React wrapper around the framework-agnostic chart. */
export const NovaChart = forwardRef<Chart | null, NovaChartProps>(function NovaChart(
  { options, onReady, className, style },
  ref,
) {
  const host = useRef<HTMLDivElement | null>(null);
  const [chart, setChart] = useState<Chart | null>(null);
  const onReadyRef = useRef(onReady);
  onReadyRef.current = onReady;
  const initialOptions = useRef(options);

  useImperativeHandle(ref, () => chart as Chart, [chart]);

  useEffect(() => {
    if (!host.current) return;
    const c = createChart(host.current, initialOptions.current ?? {});
    setChart(c);
    onReadyRef.current?.(c);
    return () => c.destroy();
  }, []);

  useEffect(() => {
    if (chart && options && options !== initialOptions.current) chart.applyOptions(options);
  }, [chart, options]);

  return <div ref={host} className={className} style={{ position: 'relative', width: '100%', height: '100%', ...style }} />;
});
