# @nova-charts/papaya

Papaya Script: write custom indicators for Nova Charts in a language compatible with Pine Script® syntax. Lexer, parser, closure compiler and a bar-by-bar series runtime with about 150 built-ins (`ta.*`, `math.*`, `str.*`, `array.*`, `input.*`, `plot`, `fill`, `hline`…). Sandboxed: no `eval`, with time, loop and recursion limits.

```ts
import { compile, papayaIndicator } from '@nova-charts/papaya';
import { registerIndicator } from '@nova-charts/indicators';

registerIndicator(papayaIndicator('papaya:my-rsi', `
//@version=5
indicator("My RSI")
len = input.int(14, "Length")
plot(ta.rsi(close, len), "RSI")
`));
```

Pine Script® is a trademark of TradingView, Inc. Papaya Script is an independent implementation, not affiliated with TradingView.

## Documentation

- [Papaya Script](../../docs/PAPAYA-SCRIPT.md)
- [Papaya Functions](../../docs/reference/PAPAYA-FUNCTIONS.md)
- [All documentation](../../docs/README.md) · [Repository](https://github.com/bichanpoudel/nova-charts)

Part of [Nova Charts](https://github.com/bichanpoudel/nova-charts), MIT licensed.
