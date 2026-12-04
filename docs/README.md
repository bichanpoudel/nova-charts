# Nova Charts documentation

Nova Charts is a charting library first: a zero-dependency engine plus indicator, drawing, scripting and data packages. The React trading terminal is an optional reference UI built on the same public APIs.

## Build with the library

- [Getting started](GETTING-STARTED.md): install, a bare chart, the web component, React, the optional terminal and its styling
- [API reference](API.md): every package's public API
- [Connecting market data](DATA-ADAPTERS.md): the `DataAdapter` contract; REST/WebSocket and static examples; events and news
- [Drawings](DRAWINGS.md): drawing from code, saving and loading, smart analyses, custom tools
- [Papaya Script](PAPAYA-SCRIPT.md): custom indicators in a language compatible with Pine Script® syntax
- [Architecture](ARCHITECTURE.md): how the engine and packages fit together
- [Automation](AUTOMATION.md): drive charts and the terminal from scripts, tests and LLM tool calls
- [Security](SECURITY.md): built-in protections and a production checklist

## References (generated from the code)

- [Indicators](reference/INDICATORS.md): all 157 indicators with inputs and outputs
- [Drawing tools](reference/DRAWING-TOOLS.md): all 96 drawing tools
- [Papaya functions](reference/PAPAYA-FUNCTIONS.md): every built-in function

Regenerate them with `pnpm docs:gen`; everything else is written by hand and its code samples are checked by `packages/ui/src/docs-examples.test.ts`.

## The optional terminal

- [User guide](USER-GUIDE.md): every terminal feature, screen by screen, with keyboard shortcuts

## For AI assistants and coding agents

- [llms.txt](../llms.txt): a compact map of the library and these documents
- [AGENTS.md](../AGENTS.md): repository map, commands and rules

## Project notes

- [Changelog](../CHANGELOG.md)
- [Decisions](project/DECISIONS.md), [progress](project/PROGRESS.md) and the [defect log](project/AUDIT.md)
