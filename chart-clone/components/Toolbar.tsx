"use client";

import { useEffect, useRef, useState } from "react";
import { AVAILABLE_INTERVALS, INTERVALS, type Interval } from "@/lib/bars";
import { DEFAULT_COLORS, INDICATOR_LABEL, validPeriod, type IndicatorKind, type IndicatorSpec } from "@/lib/indicators";
import { newId } from "@/lib/drawings";
import type { Layout } from "@/components/ChartView";

export type Tool = "cursor" | "trendline" | "hline" | "rect";

const TOOLS: { id: Tool; label: string; hint: string }[] = [
  { id: "cursor", label: "Cursor", hint: "Pan by dragging, select a drawing by clicking it. Delete removes it." },
  { id: "trendline", label: "Trend line", hint: "Drag from one point to another." },
  { id: "hline", label: "Horizontal line", hint: "Click to place a line at that price." },
  { id: "rect", label: "Rectangle", hint: "Drag to draw a box." },
];

interface SymbolItem {
  ticker: string;
  name: string;
}

interface ToolbarProps {
  symbol: string;
  onSymbol: (s: string) => void;
  interval: Interval;
  onInterval: (i: Interval) => void;
  tool: Tool;
  onTool: (t: Tool) => void;
  indicators: IndicatorSpec[];
  onIndicators: (list: IndicatorSpec[] | ((prev: IndicatorSpec[]) => IndicatorSpec[])) => void;
  layouts: Layout[];
  onLayouts: (list: Layout[] | ((prev: Layout[]) => Layout[])) => void;
  current: { symbol: string; interval: Interval; indicators: IndicatorSpec[] };
  onLoadLayout: (l: Layout) => void;
  onResetView: () => void;
  hasSelection: boolean;
  onDeleteSelected: () => void;
}

export default function Toolbar(p: ToolbarProps) {
  return (
    <div role="toolbar" aria-label="Chart" className="flex flex-wrap items-center gap-3 border-b border-border bg-surface px-3 py-2">
      <SymbolSearch current={p.symbol} onPick={p.onSymbol} />

      <div role="radiogroup" aria-label="Interval" className="flex flex-wrap gap-1">
        {INTERVALS.map((i) => {
          const enabled = AVAILABLE_INTERVALS.includes(i);
          const checked = p.interval === i;
          return (
            <button
              key={i}
              type="button"
              role="radio"
              aria-checked={checked}
              disabled={!enabled}
              title={enabled ? undefined : "Needs intraday data. Not in the demo source yet."}
              onClick={() => p.onInterval(i)}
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

      <div role="group" aria-label="Drawing tools" className="flex flex-wrap gap-1">
        {TOOLS.map((t) => (
          <button
            key={t.id}
            type="button"
            aria-pressed={p.tool === t.id}
            title={t.hint}
            onClick={() => p.onTool(t.id)}
            className={[
              "h-8 rounded-sm px-2 text-xs transition-colors duration-fast",
              p.tool === t.id ? "bg-accent text-on-accent" : "text-text-muted hover:bg-bg hover:text-text",
            ].join(" ")}
          >
            {t.label}
          </button>
        ))}
        <button
          type="button"
          disabled={!p.hasSelection}
          onClick={p.onDeleteSelected}
          className="h-8 rounded-sm px-2 text-xs text-text-muted hover:bg-bg hover:text-danger disabled:cursor-not-allowed disabled:opacity-40"
        >
          Delete drawing
        </button>
      </div>

      <IndicatorMenu indicators={p.indicators} onChange={p.onIndicators} />
      <LayoutMenu layouts={p.layouts} onChange={p.onLayouts} current={p.current} onLoad={p.onLoadLayout} />

      <button
        type="button"
        onClick={p.onResetView}
        className="h-8 rounded-sm px-2 text-xs text-text-muted hover:bg-bg hover:text-text"
        title="Reset zoom and scroll. Double-clicking the chart does the same."
      >
        Reset view
      </button>
    </div>
  );
}

function IndicatorMenu({
  indicators,
  onChange,
}: {
  indicators: IndicatorSpec[];
  onChange: (list: IndicatorSpec[] | ((prev: IndicatorSpec[]) => IndicatorSpec[])) => void;
}) {
  const [open, setOpen] = useState(false);
  const [kind, setKind] = useState<IndicatorKind>("sma");
  const [period, setPeriod] = useState(20);
  const [error, setError] = useState<string | null>(null);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!open) return;
    function onDown(e: MouseEvent) {
      if (ref.current && !ref.current.contains(e.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", onDown);
    return () => document.removeEventListener("mousedown", onDown);
  }, [open]);

  function add() {
    const problem = validPeriod(period);
    if (problem) {
      setError(problem);
      return;
    }
    setError(null);
    const color = DEFAULT_COLORS[indicators.length % DEFAULT_COLORS.length];
    onChange((list) => [...list, { id: newId(), kind, period, color }]);
  }

  return (
    <div ref={ref} className="relative">
      <button
        type="button"
        aria-expanded={open}
        aria-controls="indicator-menu"
        onClick={() => setOpen((o) => !o)}
        className="h-8 rounded-sm px-2 text-xs text-text-muted hover:bg-bg hover:text-text"
      >
        Indicators ({indicators.length})
      </button>
      {open && (
        <div id="indicator-menu" className="absolute left-0 top-9 z-10 w-72 rounded-md border border-border bg-bg p-3 shadow-pop">
          <div className="flex items-end gap-2">
            <label className="flex flex-col text-xs text-text-muted">
              Type
              <select
                value={kind}
                onChange={(e) => setKind(e.target.value as IndicatorKind)}
                className="mt-1 h-8 rounded-sm border border-border-input bg-bg px-2 text-sm text-text"
              >
                {(Object.keys(INDICATOR_LABEL) as IndicatorKind[]).map((k) => (
                  <option key={k} value={k}>
                    {INDICATOR_LABEL[k]}
                  </option>
                ))}
              </select>
            </label>
            <label className="flex flex-col text-xs text-text-muted">
              Period
              <input
                type="number"
                min={2}
                max={500}
                value={period}
                onChange={(e) => setPeriod(Number(e.target.value))}
                className="mt-1 h-8 w-20 rounded-sm border border-border-input bg-bg px-2 font-mono text-sm text-text"
              />
            </label>
            <button type="button" onClick={add} className="h-8 rounded-sm bg-accent px-3 text-xs font-semibold text-on-accent">
              Add
            </button>
          </div>
          {error && (
            <p role="alert" className="mt-2 text-xs text-danger">
              {error}
            </p>
          )}
          <ul className="mt-3 space-y-1">
            {indicators.length === 0 && <li className="text-xs text-text-muted">No indicators on this chart.</li>}
            {indicators.map((s) => (
              <li key={s.id} className="flex items-center justify-between gap-2 text-sm">
                <span className="flex items-center gap-2">
                  <span aria-hidden className="inline-block h-2 w-2 rounded-full" style={{ background: s.color }} />
                  {INDICATOR_LABEL[s.kind]} {s.period}
                </span>
                <button
                  type="button"
                  onClick={() => onChange((list) => list.filter((x) => x.id !== s.id))}
                  className="text-xs text-text-muted hover:text-danger"
                  aria-label={`Remove ${INDICATOR_LABEL[s.kind]} ${s.period}`}
                >
                  Remove
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </div>
  );
}

function LayoutMenu({
  layouts,
  onChange,
  current,
  onLoad,
}: {
  layouts: Layout[];
  onChange: (list: Layout[] | ((prev: Layout[]) => Layout[])) => void;
  current: { symbol: string; interval: Interval; indicators: IndicatorSpec[] };
  onLoad: (l: Layout) => void;
}) {
  const [name, setName] = useState("");
  const [error, setError] = useState<string | null>(null);

  function save() {
    const trimmed = name.trim();
    if (trimmed.length === 0 || trimmed.length > 80) {
      setError("Give the layout a name of 1 to 80 characters.");
      return;
    }
    setError(null);
    onChange((list) => [
      ...list.filter((l) => l.name !== trimmed),
      { name: trimmed, symbol: current.symbol, interval: current.interval, indicators: current.indicators },
    ]);
    setName("");
  }

  return (
    <details className="relative">
      <summary className="h-8 cursor-pointer list-none rounded-sm px-2 text-xs text-text-muted hover:bg-bg hover:text-text">
        Layouts ({layouts.length})
      </summary>
      <div className="absolute left-0 top-9 z-10 w-72 rounded-md border border-border bg-bg p-3 shadow-pop">
        <form
          className="flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save();
          }}
        >
          <label className="sr-only" htmlFor="layout-name">
            Layout name
          </label>
          <input
            id="layout-name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            placeholder="Name this layout"
            className="h-8 flex-1 rounded-sm border border-border-input bg-bg px-2 text-sm text-text placeholder:text-text-muted"
          />
          <button type="submit" className="h-8 rounded-sm bg-accent px-3 text-xs font-semibold text-on-accent">
            Save
          </button>
        </form>
        {error && (
          <p role="alert" className="mt-2 text-xs text-danger">
            {error}
          </p>
        )}
        <ul className="mt-3 space-y-1">
          {layouts.length === 0 && <li className="text-xs text-text-muted">No saved layouts yet.</li>}
          {layouts.map((l) => (
            <li key={l.name} className="flex items-center justify-between gap-2 text-sm">
              <button type="button" onClick={() => onLoad(l)} className="truncate text-left text-text hover:underline">
                {l.name} <span className="font-mono text-xs text-text-muted">{l.symbol} {l.interval}</span>
              </button>
              <button
                type="button"
                onClick={() => onChange((list) => list.filter((x) => x.name !== l.name))}
                className="text-xs text-text-muted hover:text-danger"
                aria-label={`Delete layout ${l.name}`}
              >
                Delete
              </button>
            </li>
          ))}
        </ul>
      </div>
    </details>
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
              className={["flex cursor-pointer items-center justify-between gap-3 px-3 py-2 text-sm", i === active ? "bg-surface" : ""].join(" ")}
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
