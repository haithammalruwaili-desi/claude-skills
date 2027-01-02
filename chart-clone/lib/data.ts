// Server-side data layer. Symbols come from data/symbols.json. Prices come from
// the provider, fetched at request time and cached in memory (lib/providers).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aggregate, AVAILABLE_INTERVALS, intervalMs, resample, type Bar, type Interval, type RowError } from "./bars";
import { fetchBars } from "./providers/yahoo";

export interface Symbol {
  ticker: string;
  exchange: string;
  kind: "stock" | "etf" | "crypto" | "forex";
  currency: string;
  name: string;
  source: "csv" | "public";
}

export interface BarsResponse {
  ticker: string;
  interval: Interval;
  bars: Bar[];
  source: string; // shown to the user, so they know where the data came from
  errors: RowError[];
  fetchedAt: number;
}

let symbols: Symbol[] | null = null;
function allSymbols(): Symbol[] {
  if (!symbols) {
    symbols = JSON.parse(readFileSync(join(process.cwd(), "data", "symbols.json"), "utf8")) as Symbol[];
  }
  return symbols;
}

/** Case-insensitive match on ticker or name. An empty query returns everything. */
export function searchSymbols(query: string, limit = 10): Symbol[] {
  const q = query.trim().toLowerCase();
  const all = allSymbols();
  if (!q) return all.slice(0, limit);
  return all
    .filter((s) => s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
    .slice(0, limit);
}

export function getSymbol(ticker: string): Symbol | undefined {
  return allSymbols().find((s) => s.ticker === ticker);
}

export type BarsResult =
  | { ok: true; data: BarsResponse }
  | { ok: false; status: 404 | 422 | 502; message: string };

/** Bars for one symbol at one interval, optionally limited to a UTC time range. */
export async function getBars(ticker: string, interval: Interval, from?: number, to?: number): Promise<BarsResult> {
  if (!getSymbol(ticker)) return { ok: false, status: 404, message: `unknown symbol "${ticker}"` };
  if (!AVAILABLE_INTERVALS.includes(interval)) {
    return { ok: false, status: 422, message: `${interval} bars are not available.` };
  }
  let fetched;
  try {
    // 4h is built from 1h. Weekly and monthly are built from daily.
    if (interval === "4h") {
      const hourly = await fetchBars(ticker, "1h");
      fetched = { ...hourly, bars: resample(hourly.bars, intervalMs("4h")) };
    } else if (interval === "1w" || interval === "1M") {
      const daily = await fetchBars(ticker, "1d");
      fetched = { ...daily, bars: aggregate(daily.bars, interval) };
    } else {
      fetched = await fetchBars(ticker, interval);
    }
  } catch (err) {
    return { ok: false, status: 502, message: `Could not get prices for ${ticker}. ${(err as Error).message}` };
  }
  let bars = fetched.bars;
  if (from !== undefined) bars = bars.filter((b) => b.ts >= from);
  if (to !== undefined) bars = bars.filter((b) => b.ts <= to);
  return {
    ok: true,
    data: {
      ticker,
      interval,
      bars,
      source: `Yahoo Finance · ${interval} bars, delayed · times in UTC`,
      errors: fetched.errors,
      fetchedAt: fetched.fetchedAt,
    },
  };
}
