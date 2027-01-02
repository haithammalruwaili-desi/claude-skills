# Architecture: charting app (a clean-room rebuild of the core features of a TradingView-style product)

Inputs: `replica/recon.md`, `replica/features.csv`. Schema: `replica/schema.sql` (14 tables, applied cleanly on Postgres 16 with a stub for Supabase's `auth.uid()`).

## Stack

| layer | choice | why |
| --- | --- | --- |
| web | Next.js (App Router) + TypeScript | one codebase for pages, route handlers and server actions |
| chart rendering | own Canvas renderer, no charting library | a library would pull in someone else's product identity; the clone's chart is a core feature, so we own it |
| styling | Tailwind, tokens from replica-design | matches the design pack |
| database | Postgres on Supabase | one database, row level security, managed backups |
| ORM | Drizzle | typed queries, SQL migrations stay readable |
| auth | Supabase Auth | same vendor as the database, so `auth.uid()` works in RLS |
| file storage | Supabase Storage | holds uploaded CSVs |
| payments | Stripe Checkout + Billing portal | standard, with webhooks for plan changes |
| email | Resend | alert emails and receipts |
| jobs | Inngest | cron for the alert evaluator, event jobs for CSV import; retries built in |
| hosting | Vercel | Next.js native |

One database, no microservices. Realtime is not in the first release: the chart polls every 15 seconds, which matches delayed data anyway.

## Market data

The recon said real-time exchange data is licensed and out of scope. So the first release has two sources only:

1. **CSV import.** The user uploads OHLCV files. A job parses them into `bars`.
2. **Public delayed data.** Only through a provider whose terms allow this use. Chosen later, behind one interface `MarketDataProvider { getBars(symbol, interval, from, to) }`. Until a provider is picked, the app runs on CSV data only.

Every symbol has a `source` column so the UI can show where data came from.

## Schema

Tables: 14. Access rules: **row level security** for every table a user can read or write directly. Nested tables (`chart_panes`, `indicators`, `drawings`, `watchlist_items`) check ownership through their parent. `symbols` and `bars` are readable by signed-in users and writable only from the server. `subscriptions` and `stripe_events` are written only by the service role.

Decisions the schema encodes:

- **Prices are `numeric(20,8)`.** No floats.
- **Times are `timestamptz`.** Drawing points store UTC time, never bar indexes, so a drawing still lines up after new bars arrive.
- **`bars` has no surrogate id.** Its primary key `(symbol_id, interval, ts)` is the natural key and keeps writes small.
- **Bar OHLC sanity is checked in the database.** `high >= low`, and open and close sit inside the range. A bad CSV row fails the insert.
- **Layouts are a grid of up to 16 panes** (`rows * cols <= 16`, position 0..15). The plan limit on panes is enforced in the server layer, so plans can change without a migration.
- **Alerts fire once.** A check constraint ties `status = 'triggered'` to `triggered_at` being set.
- **Stripe events are stored before processing** so a retried webhook is processed once.

## API

Route handlers under `/api`, each checks the session. Plan limits are checked on the server on every write.

| method path | does | who | input | output | flow |
| --- | --- | --- | --- | --- | --- |
| GET /api/symbols?q= | search symbols | signed in, guest read-only ok | q | list of symbols | F01, F05 |
| GET /api/bars?symbol&interval&from&to | bars for a chart, max 5000 per call | signed in | ids, UTC range | bars | F01, F02 |
| POST /api/csv-imports | create upload URL, record import | signed in | filename, size <= 10 MB | import id, upload URL | F01 |
| GET /api/csv-imports/:id | import status | owner | — | status, rows_loaded | F01 |
| GET /api/layouts | list layouts | owner | — | layouts | F07 |
| POST /api/layouts | create layout | owner, within plan | name, rows, cols | layout | F07 |
| GET /api/layouts/:id | layout with panes, indicators, drawings | owner | — | full layout | F03, F07 |
| PATCH /api/layouts/:id | rename, resize grid, sync flags | owner | fields, `updated_at` | layout | F07 |
| DELETE /api/layouts/:id | delete layout | owner | — | 204 | F07 |
| PUT /api/layouts/:id/panes/:position | set symbol and interval of one pane | owner | symbol_id, interval, settings | pane | F01, F07 |
| POST /api/panes/:id/indicators | add indicator, checks per-plan count | owner | kind, inputs, style | indicator | F02 |
| PATCH /api/indicators/:id | edit inputs, style, visibility | owner | fields | indicator | F02 |
| DELETE /api/indicators/:id | remove indicator | owner | — | 204 | F02 |
| POST /api/panes/:id/drawings | add drawing | owner | kind, points, style | drawing | F03 |
| PATCH /api/drawings/:id | move, restyle, lock, hide | owner | fields, `updated_at` | drawing | F03 |
| DELETE /api/drawings/:id | remove drawing | owner | — | 204 | F03 |
| GET /api/watchlists | lists with items and last price | owner | — | watchlists | F05 |
| POST /api/watchlists | create list | owner | name | watchlist | F05 |
| POST /api/watchlists/:id/items | add symbol, no duplicates | owner | symbol_id | item | F05 |
| DELETE /api/watchlists/:id/items/:symbolId | remove symbol | owner | — | 204 | F05 |
| GET /api/alerts | list alerts | owner | status filter | alerts | F04 |
| POST /api/alerts | create price alert, checks plan limit and price side | owner | symbol_id, direction, price, channels | alert | F04 |
| PATCH /api/alerts/:id | cancel an active alert | owner | status = cancelled | alert | F04 |
| DELETE /api/alerts/:id | delete alert | owner | — | 204 | F04 |
| GET /api/notifications | in-app notifications | owner | — | list, unread count | F04 |
| POST /api/notifications/read | mark read | owner | ids or all | 204 | F04 |
| GET /api/me | profile, plan, usage meters | signed in | — | profile, subscription, usage | F06, S18 |
| POST /api/billing/checkout | Stripe Checkout session | signed in | plan, billing period | checkout URL | F06 |
| POST /api/billing/portal | Stripe customer portal session | signed in | — | portal URL | S18 |
| POST /api/webhooks/stripe | plan changes from Stripe | Stripe (signature check) | raw event | 200 | F06 |

Webhooks in: Stripe only (`checkout.session.completed`, `customer.subscription.updated`, `customer.subscription.deleted`).
Webhooks out: none in the first release.

Jobs:

| name | schedule | what it does |
| --- | --- | --- |
| alert-evaluator | every minute | for each symbol with active alerts, load the latest bar close, mark crossing alerts triggered, create notifications, send emails |
| csv-import | on upload event | download the file from storage, validate each row, insert bars in batches of 1000, set status |
| stale-imports | daily | mark imports stuck in `processing` for over 1 hour as `failed` |

Not an API: the app does not expose any call to the original product's endpoints. Public data only, with the user's own keys.

## The parts that bite

- **Time zones.** Bars, alerts and drawings are stored in UTC. The chart shows the user's `profiles.timezone`, with DST handled by the formatter, never by storing local time. Tests run on a DST change day.
- **Idempotency.** Stripe webhooks arrive twice: `stripe_events` dedupes them. CSV import retries reinsert with `on conflict do nothing` on the bar primary key.
- **Races.**
  - Alert firing: `update alerts set status='triggered' ... where id=$1 and status='active'` returns a row only once, so two evaluator runs cannot both fire.
  - Layout edits from two tabs: clients send `updated_at`, the server returns 409 on mismatch.
  - Plan limits: count and insert run in one transaction, with a row lock on the user's `subscriptions` row.
- **Rate limits.** Bar requests are capped at 5000 bars per call and cached per symbol and interval for 60 seconds. Search is limited per user.
- **File size.** CSV uploads are capped at 10 MB, rows at 1,000,000.
- **Bad data.** A bar that breaks OHLC order fails the import with the row number. It is never silently fixed.
- **Polling load.** 16 panes polling every 15 seconds is 64 requests per minute per user. Batch the bar requests per layout.
- **Delayed data, labelled.** The UI shows "Delayed" or the source on every price. Hiding it would be a licensing problem.
- **Deletion.** Deleting a user cascades through every owner table (`on delete cascade` from `profiles`). Stripe customer deletion is a separate call.
- **Plan limits enforced on the server.** The UI hides a limit, the server refuses it. Never only the UI.

## Build order

1. **Vertical slice (milestone 1).** Sign up, upload a CSV, open one chart (S04), change symbol and interval (F01). Screens S01, S03, S04, S05. Tables: profiles, symbols, bars, csv_imports. Routes: auth, `/api/symbols`, `/api/bars`, `/api/csv-imports`.
2. **Must-haves (milestone 2).** Drawings (F03), built-in indicators (F02), layouts and saving (F07 partly), watchlist (F05), alerts (F04), plans and Stripe (F06). Screens S07 to S15, S18. Tables: layouts, chart_panes, indicators, drawings, watchlists, watchlist_items, alerts, notifications, subscriptions, stripe_events. Routes: the rest of the table above.
3. **Should-haves (milestone 3).** Multi-pane sync, command search (S06), bar replay (S17), screener (S16), layout manager beyond 2 panes (S12).
4. **Could-haves.** Range bars, chart snapshots, mobile.
5. **Fixes from replica-entrepreneur.** Not run yet. Will be added after that step.

## Open decisions

- **Public data provider.** Yahoo Finance's public chart endpoint is in use. Its terms restrict use of the data. Check them, or switch to a licensed provider, before a public launch.
- **Auth provider.** Supabase Auth assumed. Needs confirmation.
- **Team accounts.** Not in the first release. The schema has owner columns only.

## Summary

- Stack: Next.js + TypeScript on Vercel, Supabase (Postgres, auth, storage), Stripe, Resend, Inngest, own canvas renderer.
- Tables: 14 (schema.sql applied cleanly on Postgres 16 with a stub for `auth.uid()`).
- Routes: 30 endpoints and 3 jobs.
- Riskiest parts: chart rendering speed with thousands of bars and interaction; alert evaluation without a licensed feed and without double firing; and licensing of the public market data source.
- Next step: `/replica-design`.
