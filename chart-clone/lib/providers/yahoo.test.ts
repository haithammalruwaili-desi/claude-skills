import { describe, expect, it } from "vitest";
import { parseYahooChart } from "./yahoo";

// Hand-written fixture in the shape of the chart endpoint. Not real prices.
// Timestamps are 14:30 UTC, the New York open (gmtoffset -18000 = UTC-5).
const OPEN_1 = Date.UTC(2024, 0, 2, 14, 30) / 1000;
const OPEN_2 = Date.UTC(2024, 0, 3, 14, 30) / 1000;
const OPEN_3 = Date.UTC(2024, 0, 4, 14, 30) / 1000;
const OPEN_4 = Date.UTC(2024, 0, 5, 14, 30) / 1000;

function fixture(extra: Partial<{ timestamp: number[]; close: (number | null)[]; high: (number | null)[] }> = {}) {
  return {
    chart: {
      result: [
        {
          meta: { gmtoffset: -18000, symbol: "TEST" },
          timestamp: extra.timestamp ?? [OPEN_1, OPEN_2, OPEN_3, OPEN_4],
          indicators: {
            quote: [
              {
                open: [10, 11, null, 12],
                high: [12, 13, null, extra.high?.[3] ?? 13],
                low: [9, 10, null, 11],
                close: extra.close ?? [11, 12, null, 12],
                volume: [100, 200, null, 300],
              },
            ],
          },
        },
      ],
      error: null,
    },
  };
}

describe("parseYahooChart", () => {
  it("stamps each day at UTC midnight of the exchange's local date", () => {
    const { bars, errors } = parseYahooChart(fixture());
    expect(errors).toEqual([]);
    expect(bars.map((b) => b.ts)).toEqual([Date.UTC(2024, 0, 2), Date.UTC(2024, 0, 3), Date.UTC(2024, 0, 5)]);
  });

  it("skips days with no trade (holidays) without reporting them as errors", () => {
    const { bars } = parseYahooChart(fixture());
    expect(bars).toHaveLength(3);
    expect(bars.find((b) => b.ts === Date.UTC(2024, 0, 4))).toBeUndefined();
  });

  it("rounds binary float noise to the price's real precision", () => {
    const body = fixture();
    const q = body.chart.result[0].indicators.quote[0] as { open: (number | null)[]; high: (number | null)[]; low: (number | null)[]; close: (number | null)[] };
    q.open = [248.92999267578125, 11, null, 12];
    q.high = [250, 13, null, 13];
    q.low = [248, 10, null, 11];
    q.close = [249, 12, null, 12];
    expect(parseYahooChart(body).bars[0].open).toBe(248.93);
  });

  it("reports a bar that breaks OHLC order and keeps the rest", () => {
    const { bars, errors } = parseYahooChart(fixture({ high: [12, 13, null, 10] }));
    expect(errors).toEqual([{ row: 4, message: "high is below low" }]);
    expect(bars).toHaveLength(2);
  });

  it("returns the provider's error text when there is no chart data", () => {
    const { bars, errors } = parseYahooChart({ chart: { result: null, error: { description: "No data found" } } });
    expect(bars).toEqual([]);
    expect(errors[0].message).toBe("No data found");
  });
});

describe("parseYahooChart intraday", () => {
  it("keeps each bar's exact time instead of moving it to midnight", () => {
    const t1 = Date.UTC(2024, 0, 2, 14, 30) / 1000;
    const t2 = Date.UTC(2024, 0, 2, 14, 31) / 1000;
    const body = {
      chart: {
        result: [
          {
            meta: { gmtoffset: -18000 },
            timestamp: [t1, t2],
            indicators: { quote: [{ open: [10, 10.5], high: [11, 11], low: [9.5, 10], close: [10.5, 10.8], volume: [5, 7] }] },
          },
        ],
        error: null,
      },
    };
    const { bars, errors } = parseYahooChart(body, "intraday");
    expect(errors).toEqual([]);
    expect(bars.map((b) => b.ts)).toEqual([t1 * 1000, t2 * 1000]);
  });

  it("skips placeholder bars where nothing traded", () => {
    const t1 = Date.UTC(2024, 0, 2, 21, 0) / 1000;
    const t2 = Date.UTC(2024, 0, 2, 21, 15) / 1000;
    const body = {
      chart: {
        result: [
          {
            meta: { gmtoffset: -18000 },
            timestamp: [t1, t2],
            indicators: { quote: [{ open: [337.33, 337.33], high: [337.33, 337.33], low: [337.33, 337.33], close: [337.33, 337.33], volume: [0, 0] }] },
          },
        ],
        error: null,
      },
    };
    expect(parseYahooChart(body, "intraday").bars).toEqual([]);
    expect(parseYahooChart(body, "daily").bars).toHaveLength(1);
  });
});
