# @nova-charts/drawings

Drawing framework for Nova Charts: 96 declarative tools (lines and channels, pitchforks, Fibonacci and Gann, chart and Elliott patterns, long/short positions, volume profiles, shapes, text and notes, stickers), selection and editing with handles, undo, save/load, and smart analyses (auto trendlines, support/resistance, order blocks, fair-value gaps, harmonics).

```ts
import { DrawingManager, make, registerBuiltInTools } from '@nova-charts/drawings';

registerBuiltInTools();
const drawings = new DrawingManager(chart, { history: true });
drawings.setTool('fib-retracement');
drawings.add([make('horizontal-line', [{ time: Date.UTC(2026, 0, 5), price: 100 }])]);
localStorage.setItem('drawings', drawings.serialize());
```

## Documentation

- [Drawings](../../docs/DRAWINGS.md)
- [Drawing Tools](../../docs/reference/DRAWING-TOOLS.md)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
