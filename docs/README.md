# Nova Charts documentation

## For traders using the terminal

- [User guide](USER-GUIDE.md): every feature, screen by screen, with keyboard shortcuts
- [Papaya Script](PAPAYA-SCRIPT.md): write your own indicators (compatible with Pine Script® syntax)
- [Indicator reference](reference/INDICATORS.md): all 157 indicators with inputs and outputs
- [Drawing tool reference](reference/DRAWING-TOOLS.md): all 96 drawing tools

## For developers embedding or extending it

- [Getting started](GETTING-STARTED.md): run the demo; embed a chart, the web component or the full terminal
- [API reference](API.md): every package's public API
- [Connecting market data](DATA-ADAPTERS.md): the `DataAdapter` contract, REST/WebSocket and static examples
- [Drawings](DRAWINGS.md): drawing from code, custom tools, smart analyses
- [Automation](AUTOMATION.md): drive the terminal from scripts, tests and LLM tool calls
- [Papaya function reference](reference/PAPAYA-FUNCTIONS.md)
- [Architecture](ARCHITECTURE.md): how the packages and the engine fit together
- [Security](SECURITY.md): built-in protections and production checklist

## For AI agents

- [AGENTS.md](../AGENTS.md): repository map, commands and rules
- [llms.txt](../llms.txt): index of these documents

The reference pages are generated from the code with `pnpm docs:gen`; everything else is written by hand.
