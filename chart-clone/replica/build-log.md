# Build log: charting clone

Stack as in architecture.md, with these differences:

- Next.js pinned to 14.2.35. The first install (14.2.18) has a published security advisory.
- Data comes from CSV files and localStorage, not Postgres. Auth, billing, email and jobs are not connected (see Blocked below).

## Screens

| ID | screen | status | done | missing |
| --- | --- | --- | --- | --- |
| S04 | Chart | partial | symbol and interval, OHLCV readout, wheel zoom, drag pan, double-click reset, trend line, horizontal line, rectangle, delete, SMA, EMA and Bollinger overlays, price alerts, layouts (save and load), watchlist sidebar | RSI and MACD sub-panes, drawing lock and hide, fib tool, multi-pane layouts, command search (S06), replay (S17) |
| S05 | Symbol search | partial | dropdown by ticker or name, arrow keys and Enter | command palette (S06) |
| S13 | Watchlist | partial | create lists, add current symbol, remove, last price and daily change | rename, sorting |
| S14 | Alerts | partial | create above or below alerts with validation, cancel, remove, in-app notices | background checking, email |
| S16 | Screener | partial | daily change filter, sorted, links to chart | volume and other fields, AI screens |
| S01 | Landing | not built | | / redirects to /chart |
| S02 | Pricing | not built | | needs Stripe |
| S03 | Sign up and log in | not built | | needs an auth provider |
| S12 | Layout manager | not built | | multi-pane layouts |
| S18 | Account | not built | | needs auth |
| S06, S07 (settings dialog), S08, S09, S10, S11, S15, S17 | other | not built or folded into S04 | | see features.csv |

## Blocked (needs accounts or keys I do not have)

- **Postgres and auth (Supabase).** schema.sql is ready and applies on Postgres 16 with a stub. Needs a Supabase project and keys.
- **Billing (Stripe).** Needs Stripe keys and products. Plan limits are not enforced.
- **Email and background alerts (Resend, Inngest).** Alerts only fire while the chart page is open.
- **Market data.** Only synthetic CSV. Real delayed data needs a provider whose terms allow this use (architecture.md, open decisions).

## What was harder than expected

- **Watchlist and saved state with a first render.** The first version of the storage hook saved the fallback over stored data on mount. Fixed by saving only after the stored value has loaded.
- **Alert side effects inside a state updater** would run twice under Strict Mode and duplicate notices. Moved out of the updater.
- **A second server on the same port** kept serving an old build during testing. Stop the old server before each browser check.
- **Unknown symbol** answers 404 from `/api/bars`, which the browser logs. Correct HTTP, left as is.

## Checks

- `npx vitest run`: 32 tests pass (CSV parsing, OHLC validation, aggregation, indicators, drawing geometry and hit tests, alert crossings, screener, frame mapping).
- `npx tsc --noEmit`: passes.
- `npx next build`: passes.
- Browser (Playwright, 1440px at 2x and 390px): 18 checks pass. These cover drawing by drag and by click, selection and delete, indicator add, alert create and validation, watchlist add, wheel zoom, layout save, persistence across reload, screener results and empty state, no mobile overflow, no console errors.
- replica-diff parity score: 35.6 of 100. Must-haves: 3 of 18 fully done.
