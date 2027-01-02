// Bar types, CSV parsing with row-level validation, and aggregation.
// Pure functions: no I/O, so the same code runs on the server and in the browser.

export const INTERVALS = ["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"] as const;
export type Interval = (typeof INTERVALS)[number];

// Every interval is offered. The provider gives 1m, 5m, 15m and 1h directly,
// 4h is built from 1h, and 1d is the base for weekly and monthly.
export const AVAILABLE_INTERVALS: readonly Interval[] = ["1m", "5m", "15m", "1h", "4h", "1d", "1w", "1M"];

export const INTRADAY: readonly Interval[] = ["1m", "5m", "15m", "1h", "4h"];

export function intervalMs(interval: Interval): number {
  const map: Partial<Record<Interval, number>> = {
    "1m": 60_000,
    "5m": 300_000,
    "15m": 900_000,
    "1h": 3_600_000,
    "4h": 14_400_000,
  };
  return map[interval] ?? 0;
}

export function isInterval(value: string): value is Interval {
  return (INTERVALS as readonly string[]).includes(value);
}

/** ts is epoch milliseconds in UTC. Prices are plain numbers in this layer. */
export interface Bar {
  ts: number;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
}

export interface RowError {
  row: number; // 1-based, counting the header as row 1
  message: string;
}

export interface ParseResult {
  bars: Bar[];
  errors: RowError[];
}

const HEADER = ["date", "open", "high", "low", "close", "volume"];
const DATE_RE = /^(\d{4})-(\d{2})-(\d{2})$/;

/** Returns an error message, or null when the bar is valid. */
export function validateBar(b: Bar): string | null {
  const values = [b.open, b.high, b.low, b.close, b.volume];
  if (!values.every((v) => Number.isFinite(v))) return "values must be finite numbers";
  if (b.high < b.low) return "high is below low";
  if (b.open < b.low || b.open > b.high) return "open is outside the high-low range";
  if (b.close < b.low || b.close > b.high) return "close is outside the high-low range";
  if (b.volume < 0) return "volume is negative";
  if (b.low <= 0) return "prices must be positive";
  return null;
}

function parseDate(text: string): number | null {
  const m = DATE_RE.exec(text);
  if (!m) return null;
  const y = Number(m[1]);
  const mo = Number(m[2]);
  const d = Number(m[3]);
  const ts = Date.UTC(y, mo - 1, d);
  const check = new Date(ts);
  // Rejects 2024-02-31 and similar: Date.UTC rolls them over silently.
  if (check.getUTCFullYear() !== y || check.getUTCMonth() !== mo - 1 || check.getUTCDate() !== d) {
    return null;
  }
  return ts;
}

/**
 * Parses a daily OHLCV CSV with the header: date,open,high,low,close,volume
 * A bad row is reported with its row number and skipped. It is never silently fixed.
 * Dates must be strictly increasing, so duplicates and out-of-order rows are errors.
 */
export function parseCsv(text: string): ParseResult {
  const errors: RowError[] = [];
  const bars: Bar[] = [];
  const lines = text.split(/\r?\n/);

  const header = (lines[0] ?? "").split(",").map((h) => h.trim().toLowerCase());
  if (header.length !== HEADER.length || header.some((h, i) => h !== HEADER[i])) {
    errors.push({ row: 1, message: `header must be ${HEADER.join(",")}` });
    return { bars, errors };
  }

  let lastTs = -Infinity;
  for (let i = 1; i < lines.length; i++) {
    const raw = lines[i].trim();
    if (raw === "") continue;
    const row = i + 1;
    const cells = raw.split(",").map((c) => c.trim());
    if (cells.length !== HEADER.length) {
      errors.push({ row, message: `expected 6 columns, found ${cells.length}` });
      continue;
    }
    const ts = parseDate(cells[0]);
    if (ts === null) {
      errors.push({ row, message: `date must be a real date in YYYY-MM-DD: "${cells[0]}"` });
      continue;
    }
    if (ts <= lastTs) {
      errors.push({ row, message: "date is not after the previous row" });
      continue;
    }
    const bar: Bar = {
      ts,
      open: Number(cells[1]),
      high: Number(cells[2]),
      low: Number(cells[3]),
      close: Number(cells[4]),
      volume: Number(cells[5]),
    };
    const problem = validateBar(bar);
    if (problem) {
      errors.push({ row, message: problem });
      continue;
    }
    lastTs = ts;
    bars.push(bar);
  }
  return { bars, errors };
}

/** Key for the period a bar belongs to, in UTC. */
function periodKey(ts: number, interval: "1w" | "1M"): string {
  const d = new Date(ts);
  if (interval === "1M") {
    return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, "0")}`;
  }
  // Weeks start on Monday (UTC).
  const day = (d.getUTCDay() + 6) % 7; // Mon=0 .. Sun=6
  const monday = Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), d.getUTCDate() - day);
  return String(monday);
}

/**
 * Builds weekly or monthly bars from sorted daily bars.
 * open = first, high = max, low = min, close = last, volume = sum,
 * ts = the first day in the period.
 */
export function aggregate(daily: Bar[], interval: Interval): Bar[] {
  if (interval === "1d") return daily;
  if (interval !== "1w" && interval !== "1M") {
    throw new Error(`cannot aggregate daily bars to ${interval}`);
  }
  const out: Bar[] = [];
  let key: string | null = null;
  for (const b of daily) {
    const k = periodKey(b.ts, interval);
    if (k !== key) {
      key = k;
      out.push({ ...b });
    } else {
      const cur = out[out.length - 1];
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.volume += b.volume;
    }
  }
  return out;
}

/**
 * Groups intraday bars into buckets of bucketMs, aligned to UTC multiples of it.
 * Buckets are UTC, not exchange sessions, so a 4h bar can straddle the open.
 */
export function resample(bars: Bar[], bucketMs: number): Bar[] {
  const out: Bar[] = [];
  let key = -Infinity;
  for (const b of bars) {
    const k = Math.floor(b.ts / bucketMs) * bucketMs;
    if (k !== key) {
      key = k;
      out.push({ ...b, ts: k });
    } else {
      const cur = out[out.length - 1];
      cur.high = Math.max(cur.high, b.high);
      cur.low = Math.min(cur.low, b.low);
      cur.close = b.close;
      cur.volume += b.volume;
    }
  }
  return out;
}
