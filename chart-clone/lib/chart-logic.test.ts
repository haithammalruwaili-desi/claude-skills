import { describe, expect, it } from "vitest";
import { sma, ema, bollinger, overlaysFor, validPeriod } from "./indicators";
import { validateDrawing, distToSegment, hitShape, type Drawing } from "./drawings";
import { crosses, evaluate, validateAlertPrice, type PriceAlert } from "./alerts";
import { changePct, screen } from "./screener";
import { frame } from "./render";
import type { Bar } from "./bars";

describe("sma", () => {
  it("averages a sliding window and leaves warm-up null", () => {
    expect(sma([1, 2, 3, 4, 5], 3)).toEqual([null, null, 2, 3, 4]);
  });
  it("returns nulls when period is longer than the data", () => {
    expect(sma([1, 2], 5)).toEqual([null, null]);
  });
});

describe("ema", () => {
  it("seeds with the first SMA and follows the smoothing factor", () => {
    const out = ema([1, 2, 3, 4], 2);
    expect(out[0]).toBeNull();
    expect(out[1]).toBeCloseTo(1.5);
    // k = 2/3: 3*(2/3) + 1.5*(1/3) = 2.5
    expect(out[2]).toBeCloseTo(2.5);
  });
});

describe("bollinger", () => {
  it("has its middle band equal to the SMA and is symmetric around it", () => {
    const values = [10, 11, 12, 11, 10, 9, 10];
    const b = bollinger(values, 3, 2);
    expect(b.mid).toEqual(sma(values, 3));
    const i = 4;
    expect((b.upper[i]! + b.lower[i]!) / 2).toBeCloseTo(b.mid[i]!);
    expect(b.upper[i]! - b.mid[i]!).toBeGreaterThan(0);
  });
});

describe("overlaysFor and validPeriod", () => {
  it("returns three lines for bollinger and one for sma", () => {
    const closes = [1, 2, 3, 4, 5];
    expect(overlaysFor({ id: "a", kind: "bollinger", period: 3, color: "#fff" }, closes)).toHaveLength(3);
    expect(overlaysFor({ id: "b", kind: "sma", period: 3, color: "#fff" }, closes)).toHaveLength(1);
  });
  it("rejects periods outside 2..500", () => {
    expect(validPeriod(1)).not.toBeNull();
    expect(validPeriod(501)).not.toBeNull();
    expect(validPeriod(20)).toBeNull();
    expect(validPeriod(2.5)).not.toBeNull();
  });
});

describe("drawings", () => {
  const base = { id: "x", kind: "trendline" as const, points: [{ t: 1, p: 10 }, { t: 2, p: 11 }] };
  it("validates point counts and prices", () => {
    expect(validateDrawing(base)).toBeNull();
    expect(validateDrawing({ ...base, kind: "hline" } as Drawing)).toMatch(/needs 1 point/);
    expect(validateDrawing({ ...base, points: [{ t: 1, p: -1 }, { t: 2, p: 2 }] })).not.toBeNull();
  });
  it("measures distance to a segment, including past the ends", () => {
    expect(distToSegment(5, 5, 0, 0, 10, 0)).toBeCloseTo(5);
    expect(distToSegment(13, 4, 0, 0, 10, 0)).toBeCloseTo(5);
  });
  it("hit tests each kind", () => {
    const line = { id: "l", kind: "trendline" as const, pts: [{ x: 0, y: 0 }, { x: 100, y: 0 }], selected: false };
    expect(hitShape(line, 50, 3)).toBe(true);
    expect(hitShape(line, 50, 20)).toBe(false);
    const h = { id: "h", kind: "hline" as const, pts: [{ x: 0, y: 40 }], selected: false };
    expect(hitShape(h, 500, 42)).toBe(true);
    const r = { id: "r", kind: "rect" as const, pts: [{ x: 10, y: 10 }, { x: 50, y: 50 }], selected: false };
    expect(hitShape(r, 30, 30)).toBe(true);
    expect(hitShape(r, 200, 200)).toBe(false);
  });
});

describe("alerts", () => {
  it("fires an above-alert once, on the crossing", () => {
    const a = { direction: "above" as const, price: 10 };
    expect(crosses(a, 9, 10)).toBe(true);
    expect(crosses(a, 10, 11)).toBe(false); // already above, no new crossing
    expect(crosses(a, 9, 9.5)).toBe(false);
  });
  it("fires a below-alert on a drop through the level", () => {
    expect(crosses({ direction: "below", price: 10 }, 11, 9)).toBe(true);
  });
  it("uses the current price when there is no previous one", () => {
    expect(crosses({ direction: "above", price: 10 }, null, 10.5)).toBe(true);
  });
  it("evaluate changes only matching active alerts and reports what fired", () => {
    const alerts: PriceAlert[] = [
      { id: "1", ticker: "A", direction: "above", price: 10, status: "active" },
      { id: "2", ticker: "B", direction: "above", price: 10, status: "active" },
      { id: "3", ticker: "A", direction: "below", price: 5, status: "cancelled" },
    ];
    const r = evaluate(alerts, "A", 9, 10.2, 1000);
    expect(r.fired.map((a) => a.id)).toEqual(["1"]);
    expect(r.alerts[0].status).toBe("triggered");
    expect(r.alerts[0].triggeredPrice).toBe(10.2);
    expect(r.alerts[1].status).toBe("active");
    expect(r.alerts[2].status).toBe("cancelled");
  });
  it("validates alert prices", () => {
    expect(validateAlertPrice(0)).not.toBeNull();
    expect(validateAlertPrice(NaN)).not.toBeNull();
    expect(validateAlertPrice(12.5)).toBeNull();
  });
});

describe("screener", () => {
  it("computes percent change and handles a missing previous close", () => {
    expect(changePct(100, 110)).toBeCloseTo(10);
    expect(changePct(null, 5)).toBeNull();
  });
  it("sorts by change and filters by minimum absolute change", () => {
    const rows = [
      { ticker: "A", name: "a", last: 110, prev: 100 },
      { ticker: "B", name: "b", last: 95, prev: 100 },
      { ticker: "C", name: "c", last: 100.5, prev: 100 },
    ];
    expect(screen(rows).map((r) => r.ticker)).toEqual(["A", "C", "B"]);
    expect(screen(rows, 2).map((r) => r.ticker)).toEqual(["A", "B"]);
  });
});

describe("frame", () => {
  const bars: Bar[] = [
    { ts: 0, open: 10, high: 12, low: 9, close: 11, volume: 100 },
    { ts: 1, open: 11, high: 13, low: 10, close: 10, volume: 200 },
  ];
  it("maps prices to pixels and back", () => {
    const f = frame(bars, 400, 300);
    expect(f.price(f.y(11))).toBeCloseTo(11, 6);
  });
  it("maps a pixel to the bar under it, and null outside the plot", () => {
    const f = frame(bars, 400, 300);
    expect(f.idxAt(f.x(1))).toBe(1);
    expect(f.idxAt(-5)).toBeNull();
  });
});
