import { describe, expect, it } from "vitest";
import { aggregate, parseCsv, resample, validateBar, type Bar } from "./bars";

const HEAD = "date,open,high,low,close,volume";

describe("parseCsv", () => {
  it("parses valid rows into UTC bars", () => {
    const { bars, errors } = parseCsv(`${HEAD}\n2024-01-02,10,12,9,11,1000\n2024-01-03,11,13,10,12,1500\n`);
    expect(errors).toEqual([]);
    expect(bars).toHaveLength(2);
    expect(bars[0].ts).toBe(Date.UTC(2024, 0, 2));
    expect(bars[1].close).toBe(12);
  });

  it("accepts CRLF line endings and blank lines", () => {
    const { bars, errors } = parseCsv(`${HEAD}\r\n2024-01-02,10,12,9,11,1000\r\n\r\n2024-01-03,11,13,10,12,1500\r\n`);
    expect(errors).toEqual([]);
    expect(bars).toHaveLength(2);
  });

  it("rejects a wrong header with row 1", () => {
    const { bars, errors } = parseCsv("day,o,h,l,c,v\n2024-01-02,1,1,1,1,1");
    expect(bars).toEqual([]);
    expect(errors).toEqual([{ row: 1, message: `header must be ${HEAD}` }]);
  });

  it("reports bad rows by row number and keeps the good ones", () => {
    const text = `${HEAD}\n2024-01-02,10,12,9,11,1000\n2024-01-03,10,9,12,11,1000\n2024-01-04,10,12,9,11\n2024-02-31,1,1,1,1,1\n2024-01-05,10,12,9,11,1000`;
    const { bars, errors } = parseCsv(text);
    expect(bars.map((b) => b.ts)).toEqual([Date.UTC(2024, 0, 2), Date.UTC(2024, 0, 5)]);
    expect(errors.map((e) => e.row)).toEqual([3, 4, 5]);
    expect(errors[0].message).toBe("high is below low");
    expect(errors[1].message).toBe("expected 6 columns, found 5");
    expect(errors[2].message).toContain("real date");
  });

  it("rejects dates that are not strictly increasing", () => {
    const { bars, errors } = parseCsv(`${HEAD}\n2024-01-03,10,12,9,11,1\n2024-01-02,10,12,9,11,1\n2024-01-03,10,12,9,11,1`);
    expect(bars).toHaveLength(1);
    expect(errors.map((e) => e.row)).toEqual([3, 4]);
  });

  it("rejects a close outside the range", () => {
    const { errors } = parseCsv(`${HEAD}\n2024-01-02,10,12,9,13,1`);
    expect(errors[0].message).toBe("close is outside the high-low range");
  });
});

describe("validateBar", () => {
  const ok: Bar = { ts: 0, open: 10, high: 12, low: 9, close: 11, volume: 5 };
  it("accepts a consistent bar", () => expect(validateBar(ok)).toBeNull());
  it("rejects negative volume", () => expect(validateBar({ ...ok, volume: -1 })).toBe("volume is negative"));
  it("rejects non-positive prices", () => {
    expect(validateBar({ ...ok, low: 0, open: 0, close: 0, high: 1 })).toBe("prices must be positive");
  });
  it("rejects NaN", () => expect(validateBar({ ...ok, close: NaN })).toBe("values must be finite numbers"));
});

describe("aggregate", () => {
  // 2024-01-01 is a Monday. Two full weeks plus a partial week.
  const daily: Bar[] = [];
  for (let d = 0; d < 17; d++) {
    const ts = Date.UTC(2024, 0, 1 + d);
    const dow = new Date(ts).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    daily.push({ ts, open: 10 + d, high: 20 + d, low: 5 + d, close: 11 + d, volume: 1 });
  }

  it("returns daily bars unchanged", () => {
    expect(aggregate(daily, "1d")).toBe(daily);
  });

  it("groups weeks from Monday, with OHLCV rules", () => {
    const weeks = aggregate(daily, "1w");
    expect(weeks).toHaveLength(3);
    expect(weeks[0].ts).toBe(Date.UTC(2024, 0, 1));
    expect(weeks[0].open).toBe(daily[0].open);
    expect(weeks[0].close).toBe(daily[4].close);
    expect(weeks[0].high).toBe(Math.max(...daily.slice(0, 5).map((b) => b.high)));
    expect(weeks[0].low).toBe(Math.min(...daily.slice(0, 5).map((b) => b.low)));
    expect(weeks[0].volume).toBe(5);
  });

  it("groups months in UTC", () => {
    const jan: Bar[] = [
      { ts: Date.UTC(2024, 0, 31, 23), open: 1, high: 2, low: 1, close: 2, volume: 1 },
      { ts: Date.UTC(2024, 1, 1), open: 2, high: 3, low: 2, close: 3, volume: 1 },
    ];
    const months = aggregate(jan, "1M");
    expect(months).toHaveLength(2);
    expect(months[1].ts).toBe(Date.UTC(2024, 1, 1));
  });

  it("throws for intervals it cannot build from daily data", () => {
    expect(() => aggregate(daily, "1h")).toThrow();
  });
});

describe("resample", () => {
  const H = 3_600_000;
  const hourly: Bar[] = [0, 1, 2, 3, 4, 5].map((i) => ({
    ts: Date.UTC(2024, 0, 2, 12) + i * H,
    open: 10 + i,
    high: 12 + i,
    low: 9 + i,
    close: 11 + i,
    volume: 1,
  }));
  it("groups hourly bars into 4h buckets aligned to UTC", () => {
    const out = resample(hourly, 4 * H);
    expect(out).toHaveLength(2);
    expect(out[0].ts).toBe(Date.UTC(2024, 0, 2, 12));
    expect(out[0].open).toBe(10);
    expect(out[0].close).toBe(14); // close of the 4th hour in the bucket
    expect(out[0].high).toBe(15);
    expect(out[0].low).toBe(9);
    expect(out[0].volume).toBe(4);
  });
  it("keeps the bucket start when the first bar is not on the boundary", () => {
    const out = resample([{ ts: Date.UTC(2024, 0, 2, 13, 30), open: 1, high: 2, low: 1, close: 2, volume: 1 }], 4 * H);
    expect(out[0].ts).toBe(Date.UTC(2024, 0, 2, 12));
  });
});

describe("intervalMs", () => {
  it("gives the length of each intraday interval in milliseconds", async () => {
    const { intervalMs } = await import("./bars");
    expect(intervalMs("15m")).toBe(900_000);
    expect(intervalMs("4h")).toBe(14_400_000);
    expect(intervalMs("1d")).toBe(0);
  });
});
