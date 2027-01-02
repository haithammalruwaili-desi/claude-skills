// Pure chart geometry and drawing. No React here, so the maths can be tested.
import type { Bar, Interval } from "./bars";

export interface ChartTheme {
  up: string;
  down: string;
  grid: string;
  axisText: string;
  crosshair: string;
  accent: string;
  text: string;
}

export interface Geometry {
  plotLeft: number;
  plotRight: number;
  priceTop: number;
  priceBottom: number;
  volTop: number;
  volBottom: number;
  width: number;
  height: number;
}

const PAD_RIGHT = 64; // room for price labels
const PAD_BOTTOM = 24; // room for time labels
const PAD_TOP = 8;
const VOLUME_SHARE = 0.18; // fraction of the plot height given to volume
const MIN_SLOT = 6; // px per bar when the chart is at its default zoom

export function geometry(width: number, height: number): Geometry {
  const plotRight = Math.max(0, width - PAD_RIGHT);
  const plotBottom = Math.max(PAD_TOP, height - PAD_BOTTOM);
  const plotH = plotBottom - PAD_TOP;
  const volH = plotH * VOLUME_SHARE;
  return {
    plotLeft: 0,
    plotRight,
    priceTop: PAD_TOP,
    priceBottom: plotBottom - volH - 8,
    volTop: plotBottom - volH,
    volBottom: plotBottom,
    width,
    height,
  };
}

/** Default number of bars that fit at the normal zoom. */
export function barsThatFit(width: number): number {
  return Math.max(1, Math.floor((width - PAD_RIGHT) / MIN_SLOT));
}

/** Round step for price ticks: 1, 2 or 5 times a power of ten. */
export function niceStep(range: number, targetTicks = 5): number {
  const raw = range / targetTicks;
  const pow = Math.pow(10, Math.floor(Math.log10(raw)));
  const n = raw / pow;
  const nice = n <= 1 ? 1 : n <= 2 ? 2 : n <= 5 ? 5 : 10;
  return nice * pow;
}

export function priceTicks(min: number, max: number): number[] {
  const step = niceStep(max - min || 1);
  const out: number[] = [];
  for (let v = Math.ceil(min / step) * step; v <= max; v += step) {
    out.push(Number(v.toFixed(10)));
  }
  return out;
}

export function formatPrice(v: number): string {
  return v >= 100 ? v.toFixed(2) : v >= 1 ? v.toFixed(3) : v.toFixed(5);
}

export function formatDate(ts: number, interval: Interval): string {
  const d = new Date(ts);
  if (interval === "1m" || interval === "5m" || interval === "15m" || interval === "1h" || interval === "4h") {
    return (
      d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" }) +
      " " +
      d.toLocaleTimeString("en-GB", { hour: "2-digit", minute: "2-digit", timeZone: "UTC" })
    );
  }
  if (interval === "1M") {
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

/**
 * Maps between bar indexes, prices and pixels for the visible bars.
 * Built once per frame. Pointer handling and drawing both use it,
 * so what you click is what gets drawn.
 */
export interface Frame {
  g: Geometry;
  n: number;
  slot: number;
  min: number;
  max: number;
  volMax: number;
  x(i: number): number; // bar index -> pixel x (centre of the bar)
  idxAt(px: number): number | null; // pixel x -> bar index, null outside
  y(price: number): number; // price -> pixel y
  price(py: number): number; // pixel y -> price
}

export function frame(bars: Bar[], width: number, height: number, extraValues: number[] = []): Frame {
  const g = geometry(width, height);
  const n = bars.length;
  const slot = n > 0 ? (g.plotRight - g.plotLeft) / n : 1;
  let lo = Infinity;
  let hi = -Infinity;
  let volMax = 0;
  for (const b of bars) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
    if (b.volume > volMax) volMax = b.volume;
  }
  for (const v of extraValues) {
    if (v < lo) lo = v;
    if (v > hi) hi = v;
  }
  if (!Number.isFinite(lo)) {
    lo = 0;
    hi = 1;
  }
  const pad = (hi - lo) * 0.05 || hi * 0.01 || 1;
  const min = lo - pad;
  const max = hi + pad;
  const span = g.priceBottom - g.priceTop || 1;
  return {
    g,
    n,
    slot,
    min,
    max,
    volMax,
    x: (i) => g.plotLeft + slot * (i + 0.5),
    idxAt: (px) => {
      if (n === 0 || px < g.plotLeft || px > g.plotRight) return null;
      return Math.min(n - 1, Math.max(0, Math.floor((px - g.plotLeft) / slot)));
    },
    y: (p) => g.priceTop + ((max - p) / (max - min)) * span,
    price: (py) => max - ((py - g.priceTop) / span) * (max - min),
  };
}

export interface Overlay {
  values: (number | null)[];
  color: string;
}

export interface PxShape {
  id: string;
  kind: "trendline" | "hline" | "rect";
  pts: { x: number; y: number }[];
  selected: boolean;
}

export interface DrawOptions {
  bars: Bar[];
  interval: Interval;
  theme: ChartTheme;
  dpr: number;
  hover: number | null; // index into bars
  overlays: Overlay[];
  shapes: PxShape[];
  preview: PxShape | null; // shape being drawn
}

/** Clears and draws the whole chart. Coordinates are CSS pixels; the canvas is scaled by dpr. */
export function draw(ctx: CanvasRenderingContext2D, f: Frame, opts: DrawOptions): void {
  const { bars, theme, dpr, hover, interval, overlays, shapes, preview } = opts;
  const { g, n } = f;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, g.width, g.height);
  if (n === 0) return;
  const bodyW = Math.max(1, Math.min(f.slot * 0.7, 24));

  ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textBaseline = "middle";

  // Price grid and labels
  ctx.strokeStyle = theme.grid;
  ctx.fillStyle = theme.axisText;
  ctx.lineWidth = 1;
  ctx.textAlign = "left";
  for (const t of priceTicks(f.min, f.max)) {
    const y = Math.round(f.y(t)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(g.plotLeft, y);
    ctx.lineTo(g.plotRight, y);
    ctx.stroke();
    ctx.fillText(formatPrice(t), g.plotRight + 8, y);
  }

  // Time labels, about one every 90px
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const every = Math.max(1, Math.ceil(90 / f.slot));
  const labelHalf = 30; // keep the first and last labels inside the canvas
  for (let i = 0; i < n; i += every) {
    const lx = Math.min(Math.max(f.x(i), labelHalf), g.plotRight - labelHalf);
    ctx.fillText(formatDate(bars[i].ts, interval), lx, g.volBottom + 6);
  }

  // Candles and volume
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const up = b.close >= b.open;
    const color = up ? theme.up : theme.down;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    const cx = Math.round(f.x(i)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(cx, Math.round(f.y(b.high)));
    ctx.lineTo(cx, Math.round(f.y(b.low)));
    ctx.stroke();
    const top = f.y(Math.max(b.open, b.close));
    const bottom = f.y(Math.min(b.open, b.close));
    ctx.fillRect(f.x(i) - bodyW / 2, top, bodyW, Math.max(1, bottom - top));
    const vTop = g.volBottom - (f.volMax ? (b.volume / f.volMax) * (g.volBottom - g.volTop) : 0);
    ctx.globalAlpha = 0.35;
    ctx.fillRect(f.x(i) - bodyW / 2, vTop, bodyW, g.volBottom - vTop);
    ctx.globalAlpha = 1;
  }

  // Indicator lines (gaps where the value is null)
  ctx.lineWidth = 1.5;
  for (const o of overlays) {
    ctx.strokeStyle = o.color;
    ctx.beginPath();
    let pen = false;
    for (let i = 0; i < n; i++) {
      const v = o.values[i];
      if (v === null || v === undefined) {
        pen = false;
        continue;
      }
      const px = f.x(i);
      const py = f.y(v);
      if (pen) ctx.lineTo(px, py);
      else ctx.moveTo(px, py);
      pen = true;
    }
    ctx.stroke();
  }
  ctx.lineWidth = 1;

  // Drawings
  for (const s of [...shapes, ...(preview ? [preview] : [])]) {
    drawShape(ctx, s, theme, g);
  }

  // Crosshair
  if (hover !== null && hover >= 0 && hover < n) {
    const hx = Math.round(f.x(hover)) + 0.5;
    ctx.strokeStyle = theme.crosshair;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(hx, g.priceTop);
    ctx.lineTo(hx, g.volBottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}

function drawShape(ctx: CanvasRenderingContext2D, s: PxShape, theme: ChartTheme, g: Geometry): void {
  ctx.strokeStyle = theme.accent;
  ctx.fillStyle = theme.accent;
  ctx.lineWidth = s.selected ? 2 : 1.5;
  if (s.kind === "hline" && s.pts[0]) {
    const y = Math.round(s.pts[0].y) + 0.5;
    ctx.beginPath();
    ctx.moveTo(g.plotLeft, y);
    ctx.lineTo(g.plotRight, y);
    ctx.stroke();
  } else if (s.kind === "trendline" && s.pts.length === 2) {
    ctx.beginPath();
    ctx.moveTo(s.pts[0].x, s.pts[0].y);
    ctx.lineTo(s.pts[1].x, s.pts[1].y);
    ctx.stroke();
  } else if (s.kind === "rect" && s.pts.length === 2) {
    const [a, b] = s.pts;
    const x = Math.min(a.x, b.x);
    const y = Math.min(a.y, b.y);
    const w = Math.abs(b.x - a.x);
    const h = Math.abs(b.y - a.y);
    ctx.globalAlpha = 0.12;
    ctx.fillRect(x, y, w, h);
    ctx.globalAlpha = 1;
    ctx.strokeRect(x + 0.5, y + 0.5, w, h);
  }
  if (s.selected) {
    for (const p of s.pts) {
      ctx.fillStyle = theme.accent;
      ctx.fillRect(p.x - 3, p.y - 3, 6, 6);
    }
  }
  ctx.lineWidth = 1;
}
