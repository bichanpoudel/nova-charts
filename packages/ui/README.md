# @nova-charts/ui

React components for Nova Charts:

- `<NovaChart>`: a thin React wrapper around a core chart.
- `<Terminal>`: an optional, complete trading terminal built on the public APIs: symbol search, intervals, chart types, drawing toolbar, indicators and templates, layouts and grids, alerts, bar replay, watchlist, news and events, a Papaya Script editor.

```tsx
import { NovaChart, Terminal } from '@nova-charts/ui';

<NovaChart options={{ theme: 'dark' }} onReady={(chart) => chart.addSeries('candles').setData(bars)} />;
<Terminal adapter={myAdapter} initialSymbol="NASDAQ:AAPL" initialInterval="1D" />;
```

The terminal needs Tailwind CSS v3 with the bundled preset and `@nova-charts/ui/theme.css`; see [styling the terminal](../../docs/GETTING-STARTED.md#styling-the-terminal).

## Documentation

- [User Guide](../../docs/USER-GUIDE.md)
- [Automation](../../docs/AUTOMATION.md)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
