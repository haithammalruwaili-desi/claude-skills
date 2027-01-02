# Components: charting app

Every component below comes from the recon (`replica/recon.md`, section 5).
Tokens are role names from `tokens.css`. No raw hex.

States every interactive component supports: default, hover, active,
focus-visible (2px ring, `focus` token), disabled, and loading where it
makes sense. Keyboard and screen reader behaviour is part of each spec.

```
Button
  variants  primary (accent), secondary (surface + border), ghost, danger
  sizes     sm 32px, md 40px, lg 48px
  states    default, hover, active, focus-visible, disabled, loading
  tokens    bg accent, text on-accent, radius md, font sm/600
  a11y      real <button>. loading keeps the label and sets aria-busy.
  used on   S02, S03, S04 (toolbar), S14, S15

IconButton
  sizes     32px and 40px, always with aria-label
  states    as Button, plus pressed (aria-pressed) for toggles
  tokens    text-muted default, text on hover
  used on   S04 toolbars, S09 drawing bar, S12

TextInput / SearchInput
  states    default, focus, invalid (danger border + message), disabled
  tokens    border-input, focus ring, radius md, font sm
  a11y      label always present (visible or aria-label). error linked with aria-describedby.
  used on   S03, S05, S06, S15, S16

NumberInput
  behaviour arrow keys step by the field step; Shift multiplies by 10
  states    as TextInput, plus out-of-range error
  used on   S08 (indicator inputs), S15 (alert price)

Select and Segmented toggle
  behaviour segmented uses role="radiogroup" with arrow key movement
  used on   S02 (monthly / annual), S11 (timezone), S12 (grid)

Dialog / FloatingPanel
  behaviour focus trapped, Esc closes, returns focus to trigger.
  panel variant is draggable by its header, never modal.
  tokens    surface, shadow pop, radius lg
  used on   S07 (indicators), S08, S10, S11, S15

Tabs
  behaviour role="tablist", arrow keys move focus, Home and End
  used on   S08, S11, S18

Table / QuoteRow
  QuoteRow  symbol, last price (mono, tabular-nums), change % coloured by
            chart-up / chart-down AND a sign, so colour is never the only cue
  used on   S13 watchlist, S16 screener

Toast
  behaviour role="status", auto-dismiss 5s, never for errors that need action
  used on   all screens (alerts, import done, errors)

Toolbar
  behaviour role="toolbar", roving tabindex, arrow keys move between items
  used on   S04 top bar, S04 left drawing bar

ColourPicker
  behaviour swatches are buttons with aria-label, plus a hex input
  used on   S10, S08 style tab

PlanBadge and UsageMeter
  states   free, plus, pro, ultimate, at limit (danger)
  used on   S18, S12 (at plan limit), S14 (at plan limit)

ChartCanvas (custom, not a DOM component)
  draws    candles or bars, volume, axes, grid (chart-grid), crosshair, tooltip
  colours  chart-up, chart-down, chart-grid, chart-axis-text
  states   loading skeleton, no data, delayed-data label, error
  a11y     an adjacent text summary of the latest OHLCV for screen readers
  theme    reads the token values at mount and on theme change, not hard-coded
  used on   S04, S12 panes, S17 replica

EmptyState
  parts    short title, one sentence, one action
  copy     written fresh for this clone (never the original's text)
  used on   S13 (no symbols), S14 (no alerts), S16 (no match), S05 (no match)
```

## Copy rules

- Every label, empty state and error message is written for this clone.
- Error messages say what to do next.
- Prices and times always show the source ("delayed", "CSV: file name").

## Theme rules

- Light and dark are both supported. The chart defaults to dark.
- Contrast is checked by `python3 contrast.py` for both `tokens.json` and
  `tokens.dark.json`. Both pass AA with zero failures.
- Colour is never the only signal: up and down also carry a sign and an arrow.
