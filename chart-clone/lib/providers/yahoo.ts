// Daily prices from Yahoo Finance's public chart endpoint.
// This is an unofficial endpoint. Its terms restrict use of the data, so
// confirm the terms for your use before deploying (see replica/build-log.md).
// Nothing fetched here is written to the repository. Results are cached in memory only.
import { validateBar, type Bar, type RowError } from "../bars";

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

/**
 * Turns a Yahoo chart response into daily bars. Yahoo stamps each day at the
 * exchange open, so the stamp is shifted into the exchange's local date, then
 * set to UTC midnight. Days with missing values (holidays, halts) are skipped.
 */
export function parseYahooChart(body: YahooChart): { bars: Bar[]; errors: RowError[] } {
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
    if (o == null || h == null || l == null || c == null) return; // no trade that day
    const local = new Date(sec * 1000 + offsetMs);
    const ts = Date.UTC(local.getUTCFullYear(), local.getUTCMonth(), local.getUTCDate());
    if (ts <= lastTs) {
      errors.push({ row: i + 1, message: "date is not after the previous row" });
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

const TTL_MS = 15 * 60 * 1000; // architecture.md: prices are delayed; 15 minutes keeps requests low
const cache = new Map<string, FetchResult>();

/** Daily bars for the last two years. Cached per ticker for 15 minutes. */
export async function fetchDaily(ticker: string): Promise<FetchResult> {
  const hit = cache.get(ticker);
  if (hit && Date.now() - hit.fetchedAt < TTL_MS) return hit;

  const url = `https://query1.finance.yahoo.com/v8/finance/chart/${encodeURIComponent(ticker)}?interval=1d&range=2y`;
  const res = await fetch(url, {
    headers: { "User-Agent": "Mozilla/5.0 (chart-clone)" },
    signal: AbortSignal.timeout(8000),
    cache: "no-store",
  });
  if (!res.ok) throw new Error(`Yahoo Finance answered ${res.status} for ${ticker}`);
  const body = (await res.json()) as YahooChart;
  const parsed = parseYahooChart(body);
  if (parsed.bars.length === 0) throw new Error(`no daily bars for ${ticker}`);
  const out: FetchResult = { ...parsed, fetchedAt: Date.now() };
  cache.set(ticker, out);
  return out;
}
