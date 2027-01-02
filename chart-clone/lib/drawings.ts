// Drawings are stored in time and price, not pixels or bar indexes, so they
// stay in place when the chart is zoomed, panned or switched interval.
import type { PxShape } from "./render";

export type DrawingKind = "trendline" | "hline" | "rect";

export const POINTS_NEEDED: Record<DrawingKind, number> = {
  trendline: 2,
  hline: 1,
  rect: 2,
};

export interface DrawingPoint {
  t: number; // epoch ms, UTC
  p: number; // price
}

export interface Drawing {
  id: string;
  kind: DrawingKind;
  points: DrawingPoint[];
}

export function validateDrawing(d: Drawing): string | null {
  if (!POINTS_NEEDED[d.kind]) return `unknown drawing kind "${d.kind}"`;
  if (d.points.length !== POINTS_NEEDED[d.kind]) {
    return `${d.kind} needs ${POINTS_NEEDED[d.kind]} point(s)`;
  }
  for (const pt of d.points) {
    if (!Number.isFinite(pt.t) || !Number.isFinite(pt.p) || pt.p <= 0) return "point must have a time and a positive price";
  }
  return null;
}

/** Distance from point (px,py) to segment (ax,ay)-(bx,by). */
export function distToSegment(px: number, py: number, ax: number, ay: number, bx: number, by: number): number {
  const dx = bx - ax;
  const dy = by - ay;
  const len2 = dx * dx + dy * dy;
  if (len2 === 0) return Math.hypot(px - ax, py - ay);
  const t = Math.max(0, Math.min(1, ((px - ax) * dx + (py - ay) * dy) / len2));
  return Math.hypot(px - (ax + t * dx), py - (ay + t * dy));
}

/** Whether a pixel position is on or near a shape. */
export function hitShape(s: PxShape, x: number, y: number, tol = 6): boolean {
  if (s.kind === "hline") {
    return s.pts.length > 0 && Math.abs(y - s.pts[0].y) <= tol;
  }
  if (s.kind === "trendline" && s.pts.length === 2) {
    const [a, b] = s.pts;
    return distToSegment(x, y, a.x, a.y, b.x, b.y) <= tol;
  }
  if (s.kind === "rect" && s.pts.length === 2) {
    const [a, b] = s.pts;
    const x0 = Math.min(a.x, b.x) - tol;
    const x1 = Math.max(a.x, b.x) + tol;
    const y0 = Math.min(a.y, b.y) - tol;
    const y1 = Math.max(a.y, b.y) + tol;
    return x >= x0 && x <= x1 && y >= y0 && y <= y1;
  }
  return false;
}

export function newId(): string {
  return Math.random().toString(36).slice(2, 10) + Date.now().toString(36);
}
