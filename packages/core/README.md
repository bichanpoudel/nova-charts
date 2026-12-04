# @nova-charts/core

The Nova Charts engine: a zero-dependency TypeScript charting library for financial data. Layered Canvas 2D rendering with per-pixel decimation (100k+ bars at 60 fps), 18 chart styles, normal / log / percent / indexed price scales, multiple panes, time zones and trading sessions, and a web component.

```ts
import { createChart } from '@nova-charts/core';

const chart = createChart(document.getElementById('chart')!, { theme: 'dark' });
const candles = chart.addSeries('candles');
chart.addSeries('volume', {}, { shareDataWith: candles });
candles.setData(bars);          // { time: UTC ms, open, high, low, close, volume }[]
candles.update(liveBar);
```

Web component: `defineChartElement()` then `<nova-chart theme="light">`.

## Documentation

- [Getting Started](../../docs/GETTING-STARTED.md)
- [API reference](../../docs/API.md#nova-chartscore)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
