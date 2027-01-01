// Overlay indicators. Each returns one value per input bar, null where the
// indicator has not warmed up yet. Pure functions, no I/O.

export type IndicatorKind = "sma" | "ema" | "bollinger";

export interface IndicatorSpec {
  id: string;
  kind: IndicatorKind;
  period: number;
  color: string;
}

export const INDICATOR_LABEL: Record<IndicatorKind, string> = {
  sma: "SMA",
  ema: "EMA",
  bollinger: "Bollinger Bands",
};

export const DEFAULT_COLORS = ["#f5b700", "#c678dd", "#56b6c2", "#e06c75", "#98c379"];

export function sma(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1) return out;
  let sum = 0;
  for (let i = 0; i < values.length; i++) {
    sum += values[i];
    if (i >= period) sum -= values[i - period];
    if (i >= period - 1) out[i] = sum / period;
  }
  return out;
}

export function ema(values: number[], period: number): (number | null)[] {
  const out: (number | null)[] = new Array(values.length).fill(null);
  if (period < 1 || values.length < period) return out;
  const k = 2 / (period + 1);
  // Seed with the SMA of the first window, the usual convention.
  let prev = values.slice(0, period).reduce((a, b) => a + b, 0) / period;
  out[period - 1] = prev;
  for (let i = period; i < values.length; i++) {
    prev = values[i] * k + prev * (1 - k);
    out[i] = prev;
  }
  return out;
}

export function bollinger(values: number[], period: number, width = 2): { mid: (number | null)[]; upper: (number | null)[]; lower: (number | null)[] } {
  const mid = sma(values, period);
  const upper: (number | null)[] = new Array(values.length).fill(null);
  const lower: (number | null)[] = new Array(values.length).fill(null);
  for (let i = period - 1; i < values.length; i++) {
    const m = mid[i] as number;
    let varSum = 0;
    for (let j = i - period + 1; j <= i; j++) varSum += (values[j] - m) ** 2;
    const sd = Math.sqrt(varSum / period);
    upper[i] = m + width * sd;
    lower[i] = m - width * sd;
  }
  return { mid, upper, lower };
}

/** The overlay lines for one indicator, ready to draw. */
export function overlaysFor(spec: IndicatorSpec, closes: number[]): { values: (number | null)[]; color: string }[] {
  if (spec.kind === "sma") return [{ values: sma(closes, spec.period), color: spec.color }];
  if (spec.kind === "ema") return [{ values: ema(closes, spec.period), color: spec.color }];
  const b = bollinger(closes, spec.period);
  return [
    { values: b.upper, color: spec.color },
    { values: b.mid, color: spec.color },
    { values: b.lower, color: spec.color },
  ];
}

export function validPeriod(period: number): string | null {
  if (!Number.isInteger(period)) return "period must be a whole number";
  if (period < 2 || period > 500) return "period must be between 2 and 500";
  return null;
}
