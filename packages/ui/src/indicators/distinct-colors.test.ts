import { getIndicator, registerBuiltInIndicators, type IndicatorInstance } from '@nova-charts/indicators';
import { beforeAll, describe, expect, it } from 'vitest';
import { distinctColors } from './distinct-colors';

const inst = (type: string, colors?: Record<string, string>): IndicatorInstance => ({ id: type, type, inputs: {}, ...(colors ? { colors } : {}) });

describe('distinct overlay colours', () => {
  beforeAll(() => registerBuiltInIndicators());

  it('leaves the first indicator, and panes of their own, on their default colours', () => {
    expect(distinctColors('ema', [])).toBeUndefined();
    expect(distinctColors('rsi', [inst('rsi')])).toBeUndefined();
  });

  it('gives each further moving average its own colour', () => {
    const list: IndicatorInstance[] = [];
    for (let i = 0; i < 5; i++) list.push(inst('ema', distinctColors('ema', list)));
    const key = getIndicator('ema')!.plots[0]!;
    expect(new Set(list.map((x) => (x.colors?.[key.key] ?? key.color).toLowerCase())).size).toBe(5);
  });
});
