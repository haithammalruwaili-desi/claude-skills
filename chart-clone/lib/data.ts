// Server-side data layer. Reads the CSV files in data/ and serves them through
// the same function signatures the real database layer will use (architecture.md),
// so swapping in Postgres later changes no screen code.
import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { aggregate, AVAILABLE_INTERVALS, parseCsv, type Bar, type Interval, type RowError } from "./bars";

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
}

const DATA_DIR = join(process.cwd(), "data");

let cache: { symbols: Symbol[]; bars: Map<string, { bars: Bar[]; errors: RowError[]; file: string }> } | null = null;

function load() {
  if (cache) return cache;
  const symbols = JSON.parse(readFileSync(join(DATA_DIR, "symbols.json"), "utf8")) as Symbol[];
  const bars = new Map<string, { bars: Bar[]; errors: RowError[]; file: string }>();
  const files = readdirSync(join(DATA_DIR, "demo")).filter((f) => f.endsWith(".csv"));
  for (const file of files) {
    const ticker = file.replace(/\.csv$/, "");
    const parsed = parseCsv(readFileSync(join(DATA_DIR, "demo", file), "utf8"));
    bars.set(ticker, { ...parsed, file });
  }
  cache = { symbols, bars };
  return cache;
}

/** Case-insensitive match on ticker or name. An empty query returns everything. */
export function searchSymbols(query: string, limit = 10): Symbol[] {
  const q = query.trim().toLowerCase();
  const all = load().symbols;
  if (!q) return all.slice(0, limit);
  return all
    .filter((s) => s.ticker.toLowerCase().includes(q) || s.name.toLowerCase().includes(q))
    .slice(0, limit);
}

export function getSymbol(ticker: string): Symbol | undefined {
  return load().symbols.find((s) => s.ticker === ticker);
}

export type BarsResult =
  | { ok: true; data: BarsResponse }
  | { ok: false; status: 404 | 422; message: string };

/** Bars for one symbol at one interval, optionally limited to a UTC time range. */
export function getBars(ticker: string, interval: Interval, from?: number, to?: number): BarsResult {
  const sym = getSymbol(ticker);
  if (!sym) return { ok: false, status: 404, message: `unknown symbol "${ticker}"` };
  if (!AVAILABLE_INTERVALS.includes(interval)) {
    return {
      ok: false,
      status: 422,
      message: `no data for ${interval} yet. The demo source has daily bars only.`,
    };
  }
  const entry = load().bars.get(ticker);
  if (!entry || entry.bars.length === 0) {
    return { ok: false, status: 404, message: `no bars loaded for "${ticker}"` };
  }
  let bars = aggregate(entry.bars, interval);
  if (from !== undefined) bars = bars.filter((b) => b.ts >= from);
  if (to !== undefined) bars = bars.filter((b) => b.ts <= to);
  return {
    ok: true,
    data: {
      ticker,
      interval,
      bars,
      source: `Synthetic demo data · ${entry.file}`,
      errors: entry.errors,
    },
  };
}
