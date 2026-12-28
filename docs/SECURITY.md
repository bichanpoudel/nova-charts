# Security

How Nova Charts handles untrusted input, and what you need to do when you put it on a real site.

## What the library does for you

| Area | Protection |
| --- | --- |
| **Rendering** | Charts draw on `<canvas>`; the React UI renders all user text (symbol names, drawing text, script titles, alert messages) as text, never as HTML. There is no `dangerouslySetInnerHTML`. |
| **No browser dialogs** | Confirmations and name prompts use in-app dialogs (`askConfirm`, `askText`), never `window.prompt` / `confirm` / `alert`. |
| **Layouts** | Every layout from an import, from storage or from a deep link passes `sanitizeLayout()` (`packages/ui/src/state/sanitize.ts`). It checks types, allow-lists symbols, intervals, chart styles and scale modes, caps sizes (16 charts, 60 indicators per chart, 2,000 drawings per symbol, 100 KB per script, 5,000 characters per text, 20 MB per file), and rebuilds the object, so unknown fields are dropped. |
| **Images** | Image drawings accept only inline `data:image/(png|jpeg|gif|webp);base64` and `blob:` sources. Remote URLs are refused, so a shared layout can't load tracking pixels or taint chart snapshots. |
| **Colours** | Colours from files must be hex, `rgb[a]()`, `hsl[a]()` or a colour name. |
| **URL parameters** | `?symbol=`, `?interval=` and `?layout=` are validated before use. Anything else is ignored. |
| **Preferences** | Stored preferences are parsed defensively. Corrupt or tampered data falls back to defaults. |
| **Papaya Script** | Scripts are compiled to closures by our own interpreter. There is no `eval`, `new Function` or access to `window`, the DOM, the network or storage. A run stops after 5 s (`timeLimitMs`), a loop after 100,000 iterations on one bar, and recursion after a depth of 64. Errors are reported with line numbers and never break the chart. |
| **Alerts** | Alert messages are plain text (max 200 characters). Desktop notifications are opt-in and use the browser's permission prompt. |
| **Dependencies** | The core engine has no runtime dependencies. All packages are permissive (`pnpm run licenses` fails on anything else). |
| **Demo build** | The production build sets a strict Content-Security-Policy (`script-src 'self'`, `object-src 'none'`, no remote images) and `strict-origin-when-cross-origin` referrers. |

## What you must do as the integrator

1. **Serve over HTTPS** and send these HTTP headers (a meta tag cannot set all of them):

   ```
   Content-Security-Policy: default-src 'self'; script-src 'self'; style-src 'self' 'unsafe-inline'; img-src 'self' data: blob:; font-src 'self' data:; connect-src 'self' https://your-api.example wss://your-stream.example; object-src 'none'; base-uri 'self'; form-action 'self'; frame-ancestors 'self'
   Strict-Transport-Security: max-age=31536000; includeSubDomains
   X-Content-Type-Options: nosniff
   Referrer-Policy: strict-origin-when-cross-origin
   Permissions-Policy: camera=(), microphone=(), geolocation=()
   ```

   Narrow `connect-src` to your own data endpoints.

2. **Keep market-data and broker credentials on your server.** A `DataAdapter` runs in the browser: point it at your own backend or proxy, which holds API keys, applies rate limits and checks the signed-in user. Never put secrets into client code or `SymbolInfo`.

3. **Server-side layout storage.** If you implement `LayoutStorage` against your API, authenticate every request, scope layouts to their owner, cap request sizes, and run `sanitizeLayout()` (or the same rules) on the server too. Client-side checks protect the viewer, not your database.

4. **Sharing scripts and layouts between users.** Papaya scripts are sandboxed, but they still use CPU. Keep the time limit, and consider rate-limiting how often shared scripts are published.

5. **Alerts for real money.** Built-in alerts run while the page is open. For alerts that must never be missed, evaluate them on your server and use the client only for display.

6. **Orders and trading.** The terminal places no orders. If you add order entry, confirm every order in your own UI, check it on the server against the user's account and limits, and never trust prices or quantities sent by the client.

## Reporting a vulnerability

Please report security issues privately to the repository owner, not in a public issue. Include steps to reproduce, and allow time for a fix before disclosure.
