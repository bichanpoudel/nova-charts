import type { JSX } from 'react';
import { ChartHeader, type ChartHeaderProps, type VolumeLegend } from './ChartHeader';
import type { BarReadout } from './bar-readout';
import { useLiveValue, type LiveValue } from './live-value';

export interface LiveChartHeaderProps extends Omit<ChartHeaderProps, 'bar' | 'prevClose' | 'volume'> {
  readout: LiveValue<BarReadout>;
  volume: Omit<VolumeLegend, 'value' | 'up'> | null;
}

/** Chart header that follows the crosshair and live ticks on its own, without rendering the chart view. */
export function LiveChartHeader({ readout, volume, ...rest }: LiveChartHeaderProps): JSX.Element {
  const { bar, prev } = useLiveValue(readout);
  return <ChartHeader {...rest} bar={bar} prevClose={prev} volume={volume ? { ...volume, value: bar?.volume ?? null, up: bar ? bar.close >= bar.open : true } : null} />;
}
