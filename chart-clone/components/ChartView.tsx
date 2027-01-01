"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { AVAILABLE_INTERVALS, INTERVALS, type Bar, type Interval } from "@/lib/bars";
import { barsThatFit, draw, formatDate, formatPrice, geometry, indexAtX, type ChartTheme } from "@/lib/render";

interface SymbolItem {
  ticker: string;
  name: string;
  exchange: string;
}

interface BarsPayload {
  ticker: string;
  interval: Interval;
  bars: Bar[];
  source: string;
  truncated?: boolean;
}

function readTheme(): ChartTheme {
  const s = getComputedStyle(document.documentElement);
  const v = (name: string) => s.getPropertyValue(name).trim();
  return {
    up: v("--color-chart-up"),
    down: v("--color-chart-down"),
    grid: v("--color-chart-grid"),
    axisText: v("--color-chart-axis-text"),
    crosshair: v("--color-text-muted"),
  };
}

export default function ChartView({ initialSymbol, initialInterval }: { initialSymbol: string; initialInterval: Interval }) {
  const [symbol, setSymbol] = useState(initialSymbol);
  const [interval, setInterval] = useState<Interval>(initialInterval);
  const [payload, setPayload] = useState<BarsPayload | null>(null);
  const [status, setStatus] = useState<"loading" | "ready" | "error">("loading");
  const [message, setMessage] = useState<string | null>(null);
  const [hover, setHover] = useState<number | null>(null);
  const [size, setSize] = useState({ width: 0, height: 0 });
  const [themeTick, setThemeTick] = useState(0);

  const containerRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);

  // Load bars whenever the symbol or interval changes.
  useEffect(() => {
    let cancelled = false;
    setStatus("loading");
    setHover(null);
    const url = `/api/bars?symbol=${encodeURIComponent(symbol)}&interval=${interval}`;
    fetch(url)
      .then(async (res) => {
        const body = await res.json();
        if (cancelled) return;
        if (!res.ok) {
          setStatus("error");
          setMessage(body.error ?? "Could not load bars");
          setPayload(null);
          return;
        }
        setPayload(body as BarsPayload);
        setStatus("ready");
        setMessage(null);
      })
      .catch(() => {
        if (!cancelled) {
          setStatus("error");
          setMessage("Network error. Check your connection and try again.");
        }
      });
    return () => {
      cancelled = true;
    };
  }, [symbol, interval]);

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

  const visible = useMemo(() => {
    if (!payload) return [];
    return payload.bars.slice(-barsThatFit(size.width || 600));
  }, [payload, size.width]);

  // Draw.
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || size.width === 0 || size.height === 0) return;
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.floor(size.width * dpr);
    canvas.height = Math.floor(size.height * dpr);
    canvas.style.width = `${size.width}px`;
    canvas.style.height = `${size.height}px`;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    draw(ctx, size.width, size.height, {
      bars: visible,
      interval: (interval === "1w" || interval === "1M" ? interval : "1d") as "1d" | "1w" | "1M",
      theme: readTheme(),
      dpr,
      hover,
    });
  }, [visible, size, hover, themeTick, interval]);

  function onPointerMove(e: React.PointerEvent<HTMLCanvasElement>) {
    const rect = e.currentTarget.getBoundingClientRect();
    const idx = indexAtX(geometry(size.width, size.height), visible.length, e.clientX - rect.left);
    setHover(idx);
  }

  const readout = hover !== null ? visible[hover] : visible[visible.length - 1];

  return (
    <div className="flex h-full min-h-0 flex-col">
      <Toolbar
        symbol={symbol}
        onSymbol={setSymbol}
        interval={interval}
        onInterval={setInterval}
      />

      <div className="flex flex-wrap items-center gap-x-4 gap-y-1 border-b border-border px-3 py-2 font-mono text-xs text-text-muted" aria-live="polite">
        {readout ? (
          <>
            <span className="text-text">{symbol}</span>
            <span>{formatDate(readout.ts, interval === "1w" || interval === "1M" ? interval : "1d")}</span>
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
        {status === "loading" && (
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
          <div className="absolute inset-0 flex items-center justify-center p-6 text-sm text-text-muted">
            No bars in this range.
          </div>
        )}
        <canvas
          ref={canvasRef}
          role="img"
          aria-label={
            readout
              ? `${symbol} chart. Latest close ${formatPrice(readout.close)} on ${formatDate(readout.ts, "1d")}.`
              : `${symbol} chart`
          }
          className="block"
          onPointerMove={onPointerMove}
          onPointerLeave={() => setHover(null)}
        />
      </div>
    </div>
  );
}

function Toolbar({
  symbol,
  onSymbol,
  interval,
  onInterval,
}: {
  symbol: string;
  onSymbol: (s: string) => void;
  interval: Interval;
  onInterval: (i: Interval) => void;
}) {
  return (
    <div role="toolbar" aria-label="Chart" className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2">
      <SymbolSearch current={symbol} onPick={onSymbol} />
      <div role="radiogroup" aria-label="Interval" className="flex flex-wrap gap-1">
        {INTERVALS.map((i) => {
          const enabled = AVAILABLE_INTERVALS.includes(i);
          const checked = interval === i;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={!enabled}
              title={enabled ? undefined : "Not available from this source yet. Daily data only."}
              onClick={() => onInterval(i)}
              className={[
                "h-8 min-w-[2.5rem] rounded-sm px-2 font-mono text-xs transition-colors duration-fast",
                checked ? "bg-accent text-on-accent" : "text-text-muted hover:bg-bg hover:text-text",
                enabled ? "" : "cursor-not-allowed opacity-40",
              ].join(" ")}
            >
              {i}
            </button>
          );
        })}
      </div>
    </div>
  );
}

function SymbolSearch({ current, onPick }: { current: string; onPick: (ticker: string) => void }) {
  const [query, setQuery] = useState("");
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<SymbolItem[]>([]);
  const [active, setActive] = useState(0);
  const listId = "symbol-results";

  useEffect(() => {
    if (!open) return;
    const t = setTimeout(() => {
      fetch(`/api/symbols?q=${encodeURIComponent(query)}`)
        .then((r) => r.json())
        .then((body) => {
          setItems(body.symbols ?? []);
          setActive(0);
        })
        .catch(() => setItems([]));
    }, 150);
    return () => clearTimeout(t);
  }, [query, open]);

  function pick(ticker: string) {
    onPick(ticker);
    setQuery("");
    setOpen(false);
  }

  return (
    <div className="relative">
      <label htmlFor="symbol-input" className="sr-only">
        Symbol
      </label>
      <input
        id="symbol-input"
        type="text"
        role="combobox"
        aria-expanded={open}
        aria-controls={listId}
        aria-autocomplete="list"
        autoComplete="off"
        placeholder={current}
        value={query}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 120)}
        onChange={(e) => {
          setQuery(e.target.value);
          setOpen(true);
        }}
        onKeyDown={(e) => {
          if (e.key === "ArrowDown") {
            e.preventDefault();
            setActive((a) => Math.min(a + 1, items.length - 1));
          } else if (e.key === "ArrowUp") {
            e.preventDefault();
            setActive((a) => Math.max(a - 1, 0));
          } else if (e.key === "Enter" && items[active]) {
            e.preventDefault();
            pick(items[active].ticker);
          } else if (e.key === "Escape") {
            setOpen(false);
          }
        }}
        className="h-8 w-44 rounded-sm border border-border-input bg-bg px-2 font-mono text-sm text-text placeholder:text-text-muted focus:outline-none focus-visible:ring-2 focus-visible:ring-focus"
      />
      {open && (
        <ul
          id={listId}
          role="listbox"
          className="absolute left-0 top-9 z-10 max-h-72 w-80 overflow-auto rounded-md border border-border bg-bg py-1 shadow-pop"
        >
          {items.length === 0 && <li className="px-3 py-2 text-sm text-text-muted">No symbol matches that search.</li>}
          {items.map((s, i) => (
            <li
              key={s.ticker}
              role="option"
              aria-selected={i === active}
              onMouseDown={(e) => {
                e.preventDefault();
                pick(s.ticker);
              }}
              onMouseEnter={() => setActive(i)}
              className={[
                "flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm",
                i === active ? "bg-surface" : "",
              ].join(" ")}
            >
              <span className="font-mono text-text">{s.ticker}</span>
              <span className="truncate text-text-muted">{s.name}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
