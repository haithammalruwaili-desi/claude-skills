// Server-side data layer. Symbols come from data/symbols.json. Prices come from
// the provider, fetched at request time and cached in memory (lib/providers).
import { readFileSync } from "node:fs";
import { join } from "node:path";
import { aggregate, AVAILABLE_INTERVALS, type Bar, type Interval, type RowError } from "./bars";
import { fetchDaily } from "./providers/yahoo";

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
    return {
      ok: false,
      status: 422,
      message: `${interval} bars are not available yet. This source provides daily data, with weekly and monthly built from it.`,
    };
  }
  let fetched;
  try {
    fetched = await fetchDaily(ticker);
  } catch (err) {
    return { ok: false, status: 502, message: `Could not get prices for ${ticker}. ${(err as Error).message}` };
  }
  let bars = aggregate(fetched.bars, interval);
  if (from !== undefined) bars = bars.filter((b) => b.ts >= from);
  if (to !== undefined) bars = bars.filter((b) => b.ts <= to);
  return {
    ok: true,
    data: {
      ticker,
      interval,
      bars,
      source: "Yahoo Finance · daily closes, delayed",
      errors: fetched.errors,
      fetchedAt: fetched.fetchedAt,
    },
  };
}
