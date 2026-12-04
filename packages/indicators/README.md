# @nova-charts/indicators

157 technical indicators for Nova Charts (moving averages, oscillators, bands, volume, volatility, statistics…) as declarative definitions, the `ta` maths library, and `IndicatorManager`, which adds the series and panes to a chart and keeps them in sync with new data.

```ts
import { registerBuiltInIndicators, IndicatorManager, computeIndicator } from '@nova-charts/indicators';

registerBuiltInIndicators();
new IndicatorManager(chart).set([{ id: 'rsi', type: 'rsi', inputs: { length: 14 } }]);
const { v } = computeIndicator('rsi', columns, { length: 14 });   // no chart needed
```

Every indicator with its inputs and outputs: [reference/INDICATORS.md](../../docs/reference/INDICATORS.md).

## Documentation

- [API reference](../../docs/API.md#nova-chartsindicators)
- [Indicators](../../docs/reference/INDICATORS.md)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
