# Recon: TradingView-like charting app

Clean-room. Features and flows only. No TradingView code, logos, copy or
proprietary data. Screenshots go in `replica/screens/` for layout reference
only and are never shipped.

## 1. Scope

- Platform: web first. Mobile later.
- Core loop: open a chart, change symbol and interval, add indicators,
  draw, save the layout, set an alert, keep a watchlist.
- Audience: the user's own product.
- Proposed defaults (not yet confirmed by the user): free tier plus two paid
  tiers, built on public or delayed market data.

## 2. Sources

| source | URL | used for |
| --- | --- | --- |
| Pricing page | https://www.tradingview.com/pricing/ | plan gating: chart count, indicators per chart, alert counts, data subscriptions |
| Features page | https://www.tradingview.com/features/ | marketed feature list: layouts, chart types, volume profile, replay |
| Help center | https://www.tradingview.com/support/ | topics: Supercharts, chart settings, indicators, drawings, alerts |

Not yet read: help articles per topic, the user's own account (needs the
user to drive it), and public walkthrough videos.

## 3. Screen inventory

| ID | screen | how to reach | purpose | key components | states seen |
| --- | --- | --- | --- | --- | --- |
| S01 | Landing | site root | pitch and sign up | hero, CTA, feature sections | guest |
| S02 | Pricing | /pricing | plan comparison | plan cards, monthly/annual toggle | guest, logged in |
| S03 | Sign up / log in | header | account | form, social login | empty, error |
| S04 | Chart (main) | /chart | the product | top toolbar, left drawing toolbar, chart canvas, bottom panel, watchlist sidebar | loading, filled, no data, error |
| S05 | Symbol search | click symbol, or command search | pick a symbol | search input, result list with exchange and type | empty, results, no match |
| S06 | Command search | keyboard shortcut | run any action | palette with grouped commands | empty, results |
| S07 | Indicators dialog | toolbar "Indicators" | add indicators | search, list, favourites | empty, results |
| S08 | Indicator settings | double-click indicator | edit inputs and style | tabs: inputs, style, visibility | filled |
| S09 | Drawing toolbar | left bar | pick a drawing tool | tool groups, lock, hide, remove all | selected tool |
| S10 | Drawing settings | double-click drawing | edit colour, line, text | floating panel | filled |
| S11 | Chart settings | gear icon | global chart options | tabs: symbol, scales, grid, timezone | filled |
| S12 | Layout manager | toolbar layout button | 1, 2, 4 or more charts | grid picker, saved layouts list | filled, at plan limit |
| S13 | Watchlist sidebar | right side | track symbols | lists, quote rows with change % | empty, filled, loading |
| S14 | Alerts panel | toolbar bell | view and manage alerts | list, status, create button | empty, active, at plan limit |
| S15 | Create alert dialog | chart price click or alerts panel | set a price alert | condition, value, notification channels | default, validation error |
| S16 | Screener | /screener | filter symbols | filter row, results table | empty, results, no match |
| S17 | Bar replay bar | toolbar replay | step through history | play, step, speed | playing, paused |
| S18 | Account settings | avatar menu | profile, plan, layouts | plan badge, usage meters | free, paid |

## 4. User flows

**F01 Guest opens a chart and changes symbol**
S01 -> S04 -> S05 -> S04. Edge: unknown symbol, symbol with no data, slow load.

**F02 Add an indicator**
S04 -> S07 -> S04 -> S08. Edge: indicator limit reached on free plan.

**F03 Draw a trendline and keep it**
S04 -> S09 -> chart click drag -> S10. Save layout. Edge: reload keeps the
drawing, drawing locked.

**F04 Set a price alert**
S04 -> click price on chart -> S15 -> S14. Edge: alert limit reached,
validation of a price on the wrong side of the market.

**F05 Build a watchlist**
S13 -> add symbol via S05 -> row appears -> remove. Edge: duplicate symbol.

**F06 Sign up and upgrade**
S01 -> S03 -> S04 -> S02 -> payment -> S18. Edge: abandoned checkout.

**F07 Compare two symbols across two charts**
S04 -> S12 (pick 2) -> S05 on each -> sync on. Edge: sync off.

**F08 Bar replay a past session**
S04 -> S17 -> play, step, change speed -> exit. Edge: no history before start.

**F09 Screen for symbols**
S16 -> add filter -> results -> open one in S04.

Happy-path click count for F01 is the number to beat: 3 clicks from S04.

## 5. Components

- Button (primary, secondary, ghost, icon), with hover, pressed, disabled, loading
- Text input and search input with clear button
- Select and segmented toggle (monthly / annual)
- Dialog and floating panel (drag, close, Esc)
- Tabs
- Table and list row (quote row with colour for up and down)
- Toast
- Toolbar with groups and dividers
- Colour picker
- Number input with step
- Plan badge and usage meter
- Canvas chart (candles, volume, axes, crosshair, tooltip)

## 6. Inferred data model

```
User         id, email, name, plan (free | plus | pro | ultimate), created_at
               evidence: S03, S18. confidence: high

Layout       id, user_id, name, rows, cols, symbols[], interval, settings (json)
               evidence: S12 saved layouts. confidence: high

Chart        id, layout_id, symbol_id, interval, indicators[], drawings[]
               evidence: S04, S12. confidence: medium

Symbol       id, ticker, exchange, type (stock | crypto | forex | etf), currency
               evidence: S05 result rows. confidence: high

Bar          symbol_id, interval, ts, open, high, low, close, volume
               evidence: chart canvas, interval list. confidence: high

Indicator    id, chart_id, kind, inputs (json), style (json)
               evidence: S07, S08. confidence: high

Drawing      id, chart_id, kind (trendline | hline | fib | rect | text),
             points (json), style (json), locked, visible
               evidence: S09, S10. confidence: high

Watchlist    id, user_id, name, symbol_ids[]
               evidence: S13. confidence: high

Alert        id, user_id, symbol_id, kind (price | technical), condition,
             value, status (active | triggered | cancelled), channels[]
               evidence: S14, S15. confidence: high
```

## 7. Feature matrix

See `replica/features.csv`: 42 rows. Starts at `no` in the clone column.

## 8. What cannot be cloned

- Real-time exchange data: licensed per exchange. The clone uses delayed or
  free public data, or a CSV the user uploads.
- Options, yield curves, macro data: licensed.
- The community: ideas feed, public scripts, invite-only marketplace. Their
  network, not a feature.
- Broker connection and order placement: regulated. Out of scope.
- Brand, logo, colour palette, copy: rebrand with replica-brand.

## 9. Size

| area | size |
| --- | --- |
| Charting canvas (candles, axes, crosshair, zoom) | L |
| Drawing tools and their persistence | M |
| Indicators (built-in set, settings) | M |
| Layouts and multi-chart sync | M |
| Alerts (create, evaluate, notify) | M |
| Watchlist and search | S |
| Accounts and plans | M |
| Pine-like scripting | XL (out of first release) |

Overall: **XL** for the whole list, **L** for the core loop (F01 to F05)
alone. Scope the first release to the core loop.

Hardest parts:
1. Chart rendering at speed with thousands of bars and interaction (canvas,
   not DOM).
2. Realtime data feed and alert evaluation without a licensed source.
3. Scripting language for custom indicators (recommend: defer).

## Output

- Core loop: open a chart, change symbol and interval, add indicators, draw, save layout, set alerts, watchlist.
- Screens: 18. Flows: 9.
- Hardest: chart rendering performance, realtime data and alert evaluation, scripting language.
- Out of scope: licensed market data, community network, broker trading, brand.
- Next step: `/replica-architect`, once the user confirms the scope above.
