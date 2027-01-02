// Guards against data that belongs to an earlier symbol or interval selection.
import { evaluate, type PriceAlert } from "./alerts";
import type { Bar } from "./bars";

/**
 * Checks alerts against the last two bars. Returns null when there is nothing to check,
 * including while the loaded bars still belong to a previously selected symbol.
 * `payload.symbol` is the symbol that was requested.
 */
export function evaluatePayload(alerts: PriceAlert[], symbol: string, payload: { symbol: string; bars: Bar[] }, now: number) {
  if (payload.symbol !== symbol || payload.bars.length < 2) return null;
  const last = payload.bars[payload.bars.length - 1];
  const prev = payload.bars[payload.bars.length - 2];
  return evaluate(alerts, symbol, prev.close, last.close, now);
}

/** Tracks which request is the newest, so that late responses can be dropped. */
export function latestRequest() {
  let newest = 0;
  return {
    /** Call when a request starts. The returned function says whether it is still the newest. */
    start() {
      const id = ++newest;
      return () => id === newest;
    },
    /** Makes every request started so far stale. */
    cancel() {
      newest++;
    },
  };
}
