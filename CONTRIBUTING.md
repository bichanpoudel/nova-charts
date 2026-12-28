# Contributing

Thanks for helping improve Nova Charts.

## Setup

```sh
pnpm install
pnpm dev        # demo at http://localhost:5173
```

Node 26 (22.12+ works) and pnpm 12 (`npx pnpm@12` works without a global install).

## Before you open a pull request

All of these must pass:

```sh
pnpm typecheck
pnpm lint
pnpm test        # unit tests
pnpm e2e         # browser tests and performance gates (uses your installed Chrome)
pnpm size        # core bundle budget
pnpm run licenses
pnpm docs:gen    # if you added indicators, drawing tools or Papaya built-ins
```

## Guidelines

- Read [AGENTS.md](AGENTS.md): it lists the repository layout and the rules (no core dependencies, no hard-coded colours, UTC milliseconds, declarative tools, store actions for terminal behaviour).
- Every bug fix comes with a regression test; every new indicator with a known-value test.
- Record architectural decisions in [DECISIONS.md](docs/project/DECISIONS.md) and user-visible changes in [CHANGELOG.md](CHANGELOG.md).
- Only permissive licences (MIT, ISC, Apache-2.0, BSD) for new dependencies.
- Say "compatible with Pine Script® syntax"; never call Papaya Script "Pine Script" (TradingView trademark).

## Reporting security issues

Privately, not in a public issue: see [docs/SECURITY.md](docs/SECURITY.md).
