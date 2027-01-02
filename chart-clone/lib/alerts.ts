// Price alerts. An alert fires when the price crosses its level, once.
// Pure functions: the caller decides when to evaluate and what to store.

export type AlertDirection = "above" | "below";

export interface PriceAlert {
  id: string;
  ticker: string;
  direction: AlertDirection;
  price: number;
  status: "active" | "triggered" | "cancelled";
  triggeredPrice?: number;
  triggeredAt?: number; // epoch ms
}

/**
 * Whether the move from prev to last crosses the level in the alert's direction.
 * With no previous price, the alert fires if the last price is already past the level.
 */
export function crosses(alert: Pick<PriceAlert, "direction" | "price">, prev: number | null, last: number): boolean {
  if (alert.direction === "above") {
    return prev === null ? last >= alert.price : prev < alert.price && last >= alert.price;
  }
  return prev === null ? last <= alert.price : prev > alert.price && last <= alert.price;
}

/** Alerts that fire on this update. Returns the updated alerts and the ones that fired. */
export function evaluate(
  alerts: PriceAlert[],
  ticker: string,
  prev: number | null,
  last: number,
  now: number,
): { alerts: PriceAlert[]; fired: PriceAlert[] } {
  const fired: PriceAlert[] = [];
  const next = alerts.map((a) => {
    if (a.status !== "active" || a.ticker !== ticker) return a;
    if (!crosses(a, prev, last)) return a;
    const done: PriceAlert = { ...a, status: "triggered", triggeredPrice: last, triggeredAt: now };
    fired.push(done);
    return done;
  });
  return { alerts: next, fired };
}

export function validateAlertPrice(price: number): string | null {
  if (!Number.isFinite(price) || price <= 0) return "enter a price above zero";
  return null;
}
