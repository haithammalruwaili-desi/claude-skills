// Prices from Yahoo Finance's public chart endpoint.
// This is an unofficial endpoint. Its terms restrict use of the data, so
// confirm the terms for your use before deploying (see replica/build-log.md).
// Nothing fetched here is written to the repository. Results are cached in memory only.
import { validateBar, type Bar, type Interval, type RowError } from "../bars";

export interface FetchResult {
  bars: Bar[];
  errors: RowError[];
  fetchedAt: number;
}

interface YahooChart {
  chart?: {
    result?: {
      meta?: { gmtoffset?: number; symbol?: string };
      timestamp?: number[];
      indicators?: { quote?: { open?: (number | null)[]; high?: (number | null)[]; low?: (number | null)[]; close?: (number | null)[]; volume?: (number | null)[] }[] };
    }[] | null;
    error?: { description?: string } | null;
  };
}

// Yahoo's own interval and the longest range it serves for that interval.
const YAHOO: Partial<Record<Interval, { interval: string; range: string; ttlMs: number }>> = {
  "1m": { interval: "1m", range: "7d", ttlMs: 60_000 },
  "5m": { interval: "5m", range: "60d", ttlMs: 60_000 },
  "15m": { interval: "15m", range: "60d", ttlMs: 60_000 },
  "1h": { interval: "1h", range: "730d", ttlMs: 15 * 60_000 },
  "1d": { interval: "1d", range: "2y", ttlMs: 15 * 60_000 },
};

/**
 * Turns a Yahoo chart response into bars.
 * Daily: Yahoo stamps each day at the exchange open. The stamp is shifted into the
 * exchange's local date and set to UTC midnight, so one day is one bar.
 * Intraday: the timestamp is kept as it is.
 * Bars with a missing value (holidays, halts) are skipped. Bars that break OHLC order are reported.
 */
export function parseYahooChart(body: YahooChart, mode: "daily" | "intraday" = "daily"): { bars: Bar[]; errors: RowError[] } {
  const bars: Bar[] = [];
  const errors: RowError[] = [];
  const result = body.chart?.result?.[0];
  if (!result || !result.timestamp || !result.indicators?.quote?.[0]) {
    return { bars, errors: [{ row: 0, message: body.chart?.error?.description ?? "no chart data returned" }] };
  }
  const q = result.indicators.quote[0];
  const offsetMs = (result.meta?.gmtoffset ?? 0) * 1000;
  let lastTs = -Infinity;
  result.timestamp.forEach((sec, i) => {
    const o = q.open?.[i];
    const h = q.high?.[i];
    const l = q.low?.[i];
    const c = q.close?.[i];
    const v = q.volume?.[i];
    if (o == null || h == null || l == null || c == null) return; // no trade in that bar
    // Intraday placeholder: zero volume with one price is the market being closed, not a trade.
    if (mode === "intraday" && (v ?? 0) === 0 && o === h && h === l && l === c) return;
    let ts: number;
    if (mode === "daily") {
      const local = new Date(sec * 1000 + offsetMs);
      ts = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    } else {
      ts = sec * 1000;
    }
    if (ts <= lastTs) {
      errors.push({ row: i + 1, message: "time is not after the previous bar" });
      return;
    }
    // Yahoo sends binary float noise (248.92999267578125). Seven significant figures
    // gives 248.93 for a stock and keeps small crypto prices precise.
    const r = (x: number) => Number(x.toPrecision(7));
    const bar: Bar = { ts, open: r(o), high: r(h), low: r(l), close: r(c), volume: Math.round(v ?? 0) };
    const problem = validateBar(bar);
    if (problem) {
      errors.push({ row: i + 1, message: problem });
      return;
    }
    lastTs = ts;
    bars.push(bar);
  });
  return { bars, errors };
}

const cache = new Map<string, FetchResult>();

/** Bars for one ticker at one of Yahoo's native intervals (1m, 5m, 15m, 1h, 1d). Cached per ticker and interval. */
export async function fetchBars(ticker: string, interval: Interval): Promise<FetchResult> {
  const spec = YAHOO[interval];
  if (!spec) throw new Error(`${interval} is not fetched directly`);
  const key = `${ticker}|${interval}`;
  const hit = cache.get(key);
  if (hit && Date.now() - hit.fetchedAt < spec.ttlMs) return hit;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=${spec.interval}&range=${spec.range}`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (chart-clone)" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Yahoo Finance answered ${res.status} for ${ticker}`);
  const body = (await res.json()) as YahooChart;
  const parsed = parseYahooChart(body, interval === "1d" ? "daily" : "intraday");
  if (parsed.bars.length === 0) throw new Error(`no ${interval} bars for ${ticker}`);
  const out: FetchResult = { ...parsed, fetchedAt: Date.now() };
  cache.set(key, out);
  return out;
}
