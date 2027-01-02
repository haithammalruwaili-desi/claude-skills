// Screener over the last two closes of each symbol. Pure.

export interface ScreenRow {
  ticker: string;
  name: string;
  last: number;
  prev: number | null;
}

export interface ScreenResult extends ScreenRow {
  changePct: number | null;
}

export function changePct(prev: number | null, last: number): number | null {
  if (prev === null || prev === 0) return null;
  return ((last - prev) / prev) * 100;
}

/** Rows with a change, filtered by a minimum absolute change in percent, sorted by change descending. */
export function screen(rows: ScreenRow[], minAbsChange = 0): ScreenResult[] {
  return rows
    .map((r) => ({ ...r, changePct: changePct(r.prev, r.last) }))
    .filter((r) => r.changePct === null || Math.abs(r.changePct) >= minAbsChange)
    .sort((a, b) => (b.changePct ?? -Infinity) - (a.changePct ?? -Infinity));
}
