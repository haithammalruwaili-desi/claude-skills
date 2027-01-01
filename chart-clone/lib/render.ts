// Pure chart geometry and drawing. No React here, so the maths can be tested.
import type { Bar } from "./bars";

export interface ChartTheme {
  up: string;
  down: string;
  grid: string;
  axisText: string;
  crosshair: string;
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

export function geometry(width: number, height: number): Geometry {
  const plotLeft = 0;
  const plotRight = Math.max(0, width - PAD_RIGHT);
  const plotTop = PAD_TOP;
  const plotBottom = Math.max(plotTop, height - PAD_BOTTOM);
  const plotH = plotBottom - plotTop;
  const volH = plotH * VOLUME_SHARE;
  return {
    plotLeft,
    plotRight,
    priceTop: plotTop,
    priceBottom: plotBottom - volH - 8,
    volTop: plotBottom - volH,
    volBottom: plotBottom,
    width,
    height,
  };
}

/** How many bars fit, with at least 2px per candle. */
export function barsThatFit(width: number): number {
  return Math.max(1, Math.floor((width - PAD_RIGHT) / 6));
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

export function formatDate(ts: number, interval: "1d" | "1w" | "1M"): string {
  const d = new Date(ts);
  if (interval === "1M") {
    return d.toLocaleDateString("en-US", { month: "short", year: "numeric", timeZone: "UTC" });
  }
  return d.toLocaleDateString("en-US", { month: "short", day: "numeric", timeZone: "UTC" });
}

export function indexAtX(g: Geometry, n: number, x: number): number | null {
  if (n === 0 || x < g.plotLeft || x > g.plotRight) return null;
  const slot = (g.plotRight - g.plotLeft) / n;
  return Math.min(n - 1, Math.max(0, Math.floor((x - g.plotLeft) / slot)));
}

export interface DrawOptions {
  bars: Bar[]; // the visible bars, oldest first
  interval: "1d" | "1w" | "1M";
  theme: ChartTheme;
  dpr: number;
  hover: number | null; // index into bars
}

/** Clears and draws the whole chart. Coordinates are CSS pixels; the canvas is scaled by dpr. */
export function draw(ctx: CanvasRenderingContext2D, width: number, height: number, opts: DrawOptions): void {
  const { bars, theme, dpr, hover, interval } = opts;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  ctx.clearRect(0, 0, width, height);
  if (bars.length === 0) return;

  const g = geometry(width, height);
  const n = bars.length;
  const slot = (g.plotRight - g.plotLeft) / n;
  const bodyW = Math.max(1, Math.min(slot * 0.7, 24));
  const x = (i: number) => g.plotLeft + slot * (i + 0.5);

  let lo = Infinity;
  let hi = -Infinity;
  let volMax = 0;
  for (const b of bars) {
    if (b.low < lo) lo = b.low;
    if (b.high > hi) hi = b.high;
    if (b.volume > volMax) volMax = b.volume;
  }
  const pad = (hi - lo) * 0.05 || hi * 0.01 || 1;
  const min = lo - pad;
  const max = hi + pad;
  const py = (p: number) => g.priceTop + ((max - p) / (max - min)) * (g.priceBottom - g.priceTop);
  const vy = (v: number) => g.volBottom - (volMax ? (v / volMax) * (g.volBottom - g.volTop) : 0);

  ctx.font = "12px ui-monospace, SFMono-Regular, Menlo, monospace";
  ctx.textBaseline = "middle";

  // Price grid and labels
  ctx.strokeStyle = theme.grid;
  ctx.fillStyle = theme.axisText;
  ctx.lineWidth = 1;
  ctx.textAlign = "left";
  for (const t of priceTicks(min, max)) {
    const y = Math.round(py(t)) + 0.5;
    ctx.beginPath();
    ctx.moveTo(g.plotLeft, y);
    ctx.lineTo(g.plotRight, y);
    ctx.stroke();
    ctx.fillText(formatPrice(t), g.plotRight + 8, y);
  }

  // Time labels, about one every 90px
  ctx.textAlign = "center";
  ctx.textBaseline = "top";
  const every = Math.max(1, Math.ceil(90 / slot));
  const labelHalf = 30; // keep the first and last labels inside the canvas
  for (let i = 0; i < n; i += every) {
    const lx = Math.min(Math.max(x(i), labelHalf), g.plotRight - labelHalf);
    ctx.fillText(formatDate(bars[i].ts, interval), lx, g.volBottom + 6);
  }

  // Candles and volume
  for (let i = 0; i < n; i++) {
    const b = bars[i];
    const up = b.close >= b.open;
    const color = up ? theme.up : theme.down;
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    // wick
    ctx.beginPath();
    ctx.moveTo(Math.round(x(i)) + 0.5, Math.round(py(b.high)));
    ctx.lineTo(Math.round(x(i)) + 0.5, Math.round(py(b.low)));
    ctx.stroke();
    // body
    const top = py(Math.max(b.open, b.close));
    const bottom = py(Math.min(b.open, b.close));
    ctx.fillRect(x(i) - bodyW / 2, top, bodyW, Math.max(1, bottom - top));
    // volume
    ctx.globalAlpha = 0.35;
    ctx.fillRect(x(i) - bodyW / 2, vy(b.volume), bodyW, g.volBottom - vy(b.volume));
    ctx.globalAlpha = 1;
  }

  // Crosshair
  if (hover !== null && hover >= 0 && hover < n) {
    const hx = Math.round(x(hover)) + 0.5;
    ctx.strokeStyle = theme.crosshair;
    ctx.setLineDash([4, 4]);
    ctx.beginPath();
    ctx.moveTo(hx, g.priceTop);
    ctx.lineTo(hx, g.volBottom);
    ctx.stroke();
    ctx.setLineDash([]);
  }
}
