"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { AVAILABLE_INTERVALS, type Bar, type Interval } from "@/lib/bars";
import { barsThatFit, draw, formatDate, formatPrice, frame, type ChartTheme, type Frame, type PxShape } from "@/lib/render";
import { overlaysFor, DEFAULT_COLORS, type IndicatorSpec } from "@/lib/indicators";
import { hitShape, newId, POINTS_NEEDED, validateDrawing, type Drawing, type DrawingKind } from "@/lib/drawings";
import { validateAlertPrice, type PriceAlert } from "@/lib/alerts";
import { evaluatePayload, latestRequest } from "@/lib/stale";
import { useStored } from "@/lib/storage";
import Toolbar, { type Tool } from "@/components/Toolbar";
import Sidebar, { type Notice } from "@/components/Sidebar";

export interface BarsPayload {
  ticker: string;
  interval: Interval;
  bars: Bar[];
  source: string;
}

export interface Layout {
  name: string;
  symbol: string;
  interval: Interval;
  indicators: IndicatorSpec[];
}

const REFRESH_MS = 15000; // architecture.md: the chart polls every 15 seconds
const MIN_BARS = 10;
const MIN_DRAG_PX = 4;

function readTheme(): ChartTheme {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    up: v("--color-chart-up"),
    down: v("--color-chart-down"),
    grid: v("--color-chart-grid"),
    axisText: v("--color-chart-axis-text"),
    crosshair: v("--color-text-muted"),
    accent: v("--color-accent"),
    text: v("--color-text"),
  };
}

/** Index of the bar whose time is nearest to t. Bars are sorted by time. */
function nearestIndex(bars: Bar[], t: number): number {
  let lo = 0;
  let hi = bars.length - 1;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (bars[mid].ts < t) lo = mid + 1;
    else hi = mid;
  }
  if (lo > 0 && Math.abs(bars[lo - 1].ts - t) <= Math.abs(bars[lo].ts - t)) return lo - 1;
  return lo;
}

type Gesture =
  | { kind: "pan"; x0: number; offset0: number }
  | { kind: "draw"; shape: DrawingKind; a: { x: number; y: number }; b: { x: number; y: number } }
  | null;

export default function ChartView({ initialSymbol, initialInterval }: { initialSymbol: string; initialInterval: Interval }) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setInterval] = useState<Interval>(initialInterval);
  // `requested` is the symbol that was asked for, which says whose bars these are.
  const [payload, setPayload] = useState<(BarsPayload & { requested: string }) | null>(null);
  const requests = useRef(latestRequest());
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [themeTick, setThemeTick] = useState(0);

  // View state
  const [count, setCount] = useState<number | null>(null); // visible bars; null = default
  const [offset, setOffset] = useState(0); // bars scrolled away from the latest
  const [hover, setHover] = useState<number | null>(null);
  const [tool, setTool] = useState<Tool>("cursor");
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<PxShape | null>(null);

  // Saved state
  const [drawingsByTicker, setDrawingsByTicker] = useStored<Record<string, Drawing[]>>("drawings", {});
  const [indicators, setIndicators] = useStored<IndicatorSpec[]>("indicators", []);
  const [alerts, setAlerts] = useStored<PriceAlert[]>("alerts", []);
  const [layouts, setLayouts] = useStored<Layout[]>("layouts", []);
  const [notices, setNotices] = useState<Notice[]>([]);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const gesture = useRef<Gesture>(null);
  const viewRef = useRef<{ frame: Frame; start: number; bars: Bar[] } | null>(null);

  const bars = useMemo(() => payload?.bars ?? [], [payload]);
  const n = bars.length;
  const drawings = useMemo(() => drawingsByTicker[symbol] ?? [], [drawingsByTicker, symbol]);
  const defaultCount = barsThatFit(size.width || 600);
  const shownCount = Math.min(n, Math.max(MIN_BARS, count ?? defaultCount));
  const maxOffset = Math.max(0, n - shownCount);
  const shownOffset = Math.min(offset, maxOffset);
  const start = Math.max(0, n - shownOffset - shownCount);
  const end = n - shownOffset;
  const visible = useMemo(() => bars.slice(start, end), [bars, start, end]);

  // Indicator lines, computed on the full history, then cut to the visible range.
  const overlays = useMemo(() => {
    const closes = bars.map((b) => b.close);
    return indicators.flatMap((spec) =>
      overlaysFor(spec, closes).map((o) => ({ values: o.values.slice(start, end), color: spec.color })),
    );
  }, [indicators, bars, start, end]);

  const extra = useMemo(() => overlays.flatMap((o) => o.values.filter((v): v is number => v !== null)), [overlays]);

  // Load bars when the symbol or interval changes, and refresh on a timer.
  const loadBars = useCallback(
    (silent: boolean) => {
      if (!silent) {
        setStatus("loading");
        setHover(null);
      }
      const url = `/api/bars?symbol=${encodeURIComponent(symbol)}&interval=${interval}`;
      const isLatest = requests.current.start();
      fetch(url)
        .then(async (res) => {
          const body = await res.json();
          if (!isLatest()) return;
          if (!res.ok) {
            setStatus("error");
            setMessage(body.error ?? "Could not load bars");
            setPayload(null);
            return;
          }
          setPayload({ ...(body as BarsPayload), requested: symbol });
          setStatus("ready");
          setMessage(null);
        })
        .catch(() => {
          if (!isLatest()) return;
          setStatus("error");
          setMessage("Network error. Check your connection and try again.");
        });
    },
    [symbol, interval],
  );

  useEffect(() => {
    loadBars(false);
    const t = window.setInterval(() => loadBars(true), REFRESH_MS);
    const pending = requests.current;
    return () => {
      window.clearInterval(t);
      pending.cancel();
    };
  }, [loadBars]);

  // Reset the view when the symbol or interval changes.
  useEffect(() => {
    setCount(null);
    setOffset(0);
    setSelected(null);
  }, [symbol, interval]);

  // Price alerts: check the latest close against the previous one, once per refresh.
  // Fired alerts stop being active, so a second check never fires them again.
  const alertsRef = useRef(alerts);
  alertsRef.current = alerts;
  useEffect(() => {
    if (!payload) return;
    const result = evaluatePayload(alertsRef.current, symbol, { symbol: payload.requested, bars: payload.bars }, Date.now());
    if (!result || result.fired.length === 0) return;
    const last = payload.bars[payload.bars.length - 1];
    setAlerts(result.alerts);
    setNotices((list) =>
      [
        ...result.fired.map((a) => ({
          id: newId(),
          text: `${symbol} ${a.direction === "above" ? "rose above" : "fell below"} ${formatPrice(a.price)} (now ${formatPrice(last.close)})`,
        })),
        ...list,
      ].slice(0, 20),
    );
  }, [payload, symbol, setAlerts]);

  // Track the container size.
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([entry]) => {
      const { width, height } = entry.contentRect;
      setSize({ width: Math.floor(width), height: Math.floor(height) });
    });
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  // Redraw when the theme changes.
  useEffect(() => {
    const obs = new MutationObserver(() => setThemeTick((t) => t + 1));
    obs.observe(document.documentElement, { attributes: true, attributeFilter: ["data-theme"] });
    return () => obs.disconnect();
  }, []);

  // Keyboard: delete the selected drawing, Escape leaves drawing mode.
  useEffect(() => {
    function onKey(e: KeyboardEvent) {
      const target = e.target as HTMLElement;
      if (target.closest("input, textarea, select")) return;
      if ((e.key === "Delete" || e.key === "Backspace") && selected) {
        setDrawingsByTicker((all) => ({
          ...all,
          [symbol]: (all[symbol] ?? []).filter((d) => d.id !== selected),
        }));
        setSelected(null);
      } else if (e.key === "Escape") {
        setTool("cursor");
        setPreview(null);
        gesture.current = null;
      }
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [selected, symbol, setDrawingsByTicker]);

  // Build the frame and the shapes for the current view.
  const f = useMemo(() => {
    if (size.width === 0 || size.height === 0) return null;
    return frame(visible, size.width, size.height, extra);
  }, [visible, size, extra]);

  const shapes: PxShape[] = useMemo(() => {
    if (!f) return [];
    return drawings.flatMap((d) => {
      if (validateDrawing(d) !== null) return [];
      const pts = d.points.map((pt) => {
        const gi = nearestIndex(bars, pt.t);
        return { x: f.x(gi - start), y: f.y(pt.p) };
      });
      return [{ id: d.id, kind: d.kind, pts, selected: d.id === selected }];
    });
  }, [f, drawings, bars, start, selected]);

  useEffect(() => {
    viewRef.current = f ? { frame: f, start, bars: visible } : null;
  }, [f, start, visible]);

  // Draw.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !f) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx, f, {
      bars: visible,
      interval,
      theme: readTheme(),
      dpr,
      hover,
      overlays,
      shapes,
      preview,
    });
  }, [f, visible, hover, overlays, shapes, preview, themeTick, interval, size]);

  // Pointer handling. All coordinates are CSS pixels relative to the canvas.
  function localXY(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    return { x: e.clientX - rect.left, y: e.clientY - rect.top };
  }

  function onPointerDown(e: React.PointerEvent<HTMLCanvasElement>) {
    const v = viewRef.current;
    if (!v) return;
    const { x, y } = localXY(e);
    if (tool === "cursor") {
      const hit = [...shapes].reverse().find((s) => hitShape(s, x, y));
      if (hit) {
        setSelected(hit.id);
        return;
      }
      setSelected(null);
      gesture.current = { kind: "pan", x0: x, offset0: shownOffset };
      e.currentTarget.setPointerCapture(e.pointerId);
      return;
    }
    if (tool === "hline") {
      commitDrawing("hline", [{ x, y }]);
      return;
    }
    gesture.current = { kind: "draw", shape: tool, a: { x, y }, b: { x, y } };
    setPreview({ id: "preview", kind: tool, pts: [{ x, y }, { x, y }], selected: false });
    e.currentTarget.setPointerCapture(e.pointerId);
  }

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const v = viewRef.current;
    if (!v) return;
    const { x, y } = localXY(e);
    const g = gesture.current;
    if (g?.kind === "pan") {
      const slot = v.frame.slot || 1;
      const bars = Math.round((x - g.x0) / slot);
      setOffset(Math.max(0, Math.min(maxOffset, g.offset0 + bars)));
      setHover(null);
      return;
    }
    if (g?.kind === "draw") {
      g.b = { x, y };
      setPreview({ id: "preview", kind: g.shape, pts: [g.a, g.b], selected: false });
      return;
    }
    setHover(v.frame.idxAt(x));
  }

  function onPointerUp(e: React.PointerEvent<HTMLCanvasElement>) {
    const g = gesture.current;
    gesture.current = null;
    if (g?.kind === "draw") {
      const moved = Math.hypot(g.b.x - g.a.x, g.b.y - g.a.y) >= MIN_DRAG_PX;
      setPreview(null);
      if (moved) commitDrawing(g.shape, [g.a, g.b]);
    }
    if (e.currentTarget.hasPointerCapture(e.pointerId)) e.currentTarget.releasePointerCapture(e.pointerId);
  }

  /** Converts pixel points to time and price, and stores the drawing for this symbol. */
  function commitDrawing(kind: DrawingKind, px: { x: number; y: number }[]) {
    const v = viewRef.current;
    if (!v) return;
    const points = px.slice(0, POINTS_NEEDED[kind]).map((p) => {
      const idx = Math.max(0, Math.min(v.bars.length - 1, v.frame.idxAt(p.x) ?? 0));
      return { t: bars[v.start + idx].ts, p: v.frame.price(p.y) };
    });
    const d: Drawing = { id: newId(), kind, points };
    if (validateDrawing(d) !== null) return;
    setDrawingsByTicker((all) => ({ ...all, [symbol]: [...(all[symbol] ?? []), d] }));
    setSelected(d.id);
    setTool("cursor");
  }

  function onWheel(e: React.WheelEvent<HTMLCanvasElement>) {
    if (n === 0) return;
    const factor = e.deltaY > 0 ? 1.15 : 1 / 1.15;
    const next = Math.round(Math.max(MIN_BARS, Math.min(n, shownCount * factor)));
    setCount(next === defaultCount ? null : next);
  }

  function resetView() {
    setCount(null);
    setOffset(0);
  }

  // Alerts
  function addAlert(direction: "above" | "below", price: number): string | null {
    const problem = validateAlertPrice(price);
    if (problem) return problem;
    setAlerts((list) => [
      ...list,
      { id: newId(), ticker: symbol, direction, price, status: "active" },
    ]);
    return null;
  }

  const lastClose = bars.length ? bars[bars.length - 1].close : null;
  const readout = hover !== null ? visible[hover] : visible[visible.length - 1];
  const readoutInterval = interval;

  return (
    <div className="flex h-full min-h-0">
      <div className="flex min-w-0 flex-1 flex-col">
        <Toolbar
          symbol={symbol}
          onSymbol={setSymbol}
          interval={interval}
          onInterval={setInterval}
          tool={tool}
          onTool={(t) => {
            setTool(t);
            setPreview(null);
          }}
          indicators={indicators}
          onIndicators={setIndicators}
          layouts={layouts}
          onLayouts={setLayouts}
          current={{ symbol, interval, indicators }}
          onLoadLayout={(l) => {
            setSymbol(l.symbol);
            setInterval(l.interval);
            setIndicators(l.indicators);
          }}
          onResetView={resetView}
          hasSelection={selected !== null}
          onDeleteSelected={() => {
            if (!selected) return;
            setDrawingsByTicker((all) => ({ ...all, [symbol]: (all[symbol] ?? []).filter((d) => d.id !== selected) }));
            setSelected(null);
          }}
        />

        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2 font-mono text-xs text-text-muted" aria-live="polite">
          {readout ? (
            <>
              <span className="text-text">{symbol}</span>
              <span>{formatDate(readout.ts, readoutInterval)}</span>
              <span>O {formatPrice(readout.open)}</span>
              <span>H {formatPrice(readout.high)}</span>
              <span>L {formatPrice(readout.low)}</span>
              <span>C {formatPrice(readout.close)}</span>
              <span>Vol {Math.round(readout.volume).toLocaleString("en-US")}</span>
            </>
          ) : (
            <span>{symbol}</span>
          )}
          <span className="ms-auto">{payload ? payload.source : ""}</span>
        </div>

        <div ref={containerRef} className="relative min-h-0 flex-1">
          {status === "loading" && !payload && (
            <div className="absolute inset-0 animate-pulse bg-surface" role="status" aria-label="Loading chart" />
          )}
          {status === "error" && (
            <div className="absolute inset-0 flex items-center justify-center p-6">
              <div className="max-w-sm text-center">
                <p className="text-base font-semibold text-danger">No chart for this selection</p>
                <p className="mt-2 text-sm text-text-muted">{message}</p>
              </div>
            </div>
          )}
          {status === "ready" && visible.length === 0 && (
            <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-text-muted">No bars in this range.</div>
          )}
          <canvas
            ref={canvasRef}
            role="img"
            aria-label={
              readout
                ? `${symbol} chart. Latest close ${formatPrice(lastClose ?? readout.close)} on ${formatDate(readout.ts, "1d")}.`
                : `${symbol} chart`
            }
            className={["block touch-none", tool === "cursor" ? "cursor-crosshair" : "cursor-cell"].join(" ")}
            onPointerDown={onPointerDown}
            onPointerMove={onPointerMove}
            onPointerUp={onPointerUp}
            onPointerLeave={() => {
              if (!gesture.current) setHover(null);
            }}
            onWheel={onWheel}
            onDoubleClick={resetView}
          />
        </div>
      </div>

      <Sidebar
        symbol={symbol}
        interval={interval}
        onOpen={setSymbol}
        lastClose={lastClose}
        alerts={alerts.filter((a) => a.ticker === symbol)}
        allAlerts={alerts}
        onAddAlert={addAlert}
        onCancelAlert={(id) => setAlerts((list) => list.map((a) => (a.id === id && a.status === "active" ? { ...a, status: "cancelled" } : a)))}
        onRemoveAlert={(id) => setAlerts((list) => list.filter((a) => a.id !== id))}
        notices={notices}
        onDismissNotice={(id) => setNotices((list) => list.filter((x) => x.id !== id))}
      />
    </div>
  );
}
