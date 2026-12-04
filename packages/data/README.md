# @nova-charts/data

The `DataAdapter` contract that connects Nova Charts to any market data source (history, live updates, symbol search, corporate events and news), trading-session and market-status helpers, and `MockAdapter`, a deterministic simulated feed for demos and tests. No market data is bundled.

```ts
import type { DataAdapter } from '@nova-charts/data';

const adapter: DataAdapter = {
  id: 'my-feed', name: 'My feed',
  searchSymbols, resolveSymbol, getBars, subscribe, unsubscribe,
  getEvents,   // optional: earnings, dividends, splits, news
};
```

## Documentation

- [Data Adapters](../../docs/DATA-ADAPTERS.md)
- [API reference](../../docs/API.md#nova-chartsdata)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
