import { describe, expect, it } from "vitest";
import type { PriceAlert } from "./alerts";
import type { Bar } from "./bars";
import { evaluatePayload, latestRequest } from "./stale";

const bar = (ts: number, close: number): Bar => ({ ts, open: close, high: close, low: close, close, volume: 1 });

const alerts: PriceAlert[] = [{ id: "1", ticker: "BBB", direction: "above", price: 10, status: "active" }];
// AAA's last move crosses 10, which is also BBB's alert level.
const barsOfAAA = [bar(1, 9), bar(2, 11)];

describe("evaluatePayload", () => {
  it("does not check one symbol's alerts against another symbol's bars", () => {
    expect(evaluatePayload(alerts, "BBB", { symbol: "AAA", bars: barsOfAAA }, 1000)).toBeNull();
  });
  it("fires when the bars belong to the selected symbol", () => {
    const result = evaluatePayload(alerts, "BBB", { symbol: "BBB", bars: barsOfAAA }, 1000);
    expect(result?.fired.map((a) => a.id)).toEqual(["1"]);
  });
});

describe("latestRequest", () => {
  it("marks an earlier request as stale once a newer one starts", () => {
    const requests = latestRequest();
    const first = requests.start();
    const second = requests.start();
    expect(first()).toBe(false);
    expect(second()).toBe(true);
  });
  it("marks a request as stale once it is cancelled", () => {
    const requests = latestRequest();
    const first = requests.start();
    requests.cancel();
    expect(first()).toBe(false);
  });
});
