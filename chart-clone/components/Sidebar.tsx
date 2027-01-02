"use client";

import { useEffect, useState } from "react";
import type { Interval } from "@/lib/bars";
import { formatPrice } from "@/lib/render";
import { changePct } from "@/lib/screener";
import type { PriceAlert } from "@/lib/alerts";
import { useStored } from "@/lib/storage";

export interface Notice {
  id: string;
  text: string;
}

interface Watchlist {
  name: string;
  tickers: string[];
}

interface Quote {
  last: number;
  prev: number | null;
}

interface SidebarProps {
  symbol: string;
  interval: Interval;
  onOpen: (ticker: string) => void;
  lastClose: number | null;
  alerts: PriceAlert[];
  allAlerts: PriceAlert[];
  onAddAlert: (direction: "above" | "below", price: number) => string | null;
  onCancelAlert: (id: string) => void;
  onRemoveAlert: (id: string) => void;
  notices: Notice[];
  onDismissNotice: (id: string) => void;
}

export default function Sidebar(p: SidebarProps) {
  return (
    <aside aria-label="Watchlists and alerts" className="hidden h-full w-sidebar-right shrink-0 flex-col overflow-y-auto border-l border-border bg-surface lg:flex">
      <Notices notices={p.notices} onDismiss={p.onDismissNotice} />
      <WatchlistPanel symbol={p.symbol} onOpen={p.onOpen} />
      <AlertsPanel
        symbol={p.symbol}
        lastClose={p.lastClose}
        alerts={p.alerts}
        onAdd={p.onAddAlert}
        onCancel={p.onCancelAlert}
        onRemove={p.onRemoveAlert}
      />
    </aside>
  );
}

function Notices({ notices, onDismiss }: { notices: Notice[]; onDismiss: (id: string) => void }) {
  if (notices.length === 0) return null;
  return (
    <section aria-labelledby="notices-title" className="border-b border-border p-3">
      <h2 id="notices-title" className="text-sm font-semibold">
        Notifications
      </h2>
      <ul role="status" className="mt-2 space-y-2">
        {notices.map((n) => (
          <li key={n.id} className="flex items-start justify-between gap-2 text-xs">
            <span>{n.text}</span>
            <button type="button" onClick={() => onDismiss(n.id)} className="shrink-0 text-text-muted hover:text-text">
              Dismiss
            </button>
          </li>
        ))}
      </ul>
    </section>
  );
}

function WatchlistPanel({ symbol, onOpen }: { symbol: string; onOpen: (t: string) => void }) {
  const [lists, setLists] = useStored<Watchlist[]>("watchlists", [{ name: "Main", tickers: [] }]);
  const [activeName, setActiveName] = useState("Main");
  const [quotes, setQuotes] = useState<Record<string, Quote>>({});
  const active = lists.find((l) => l.name === activeName) ?? lists[0];

  // Quotes for the list, from the last two daily closes. Refreshed with the chart.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      active.tickers.forEach((t) => {
        fetch(`/api/bars?symbol=${encodeURIComponent(t)}&interval=1d`)
          .then((r) => (r.ok ? r.json() : null))
          .then((body) => {
            if (cancelled || !body || body.bars.length === 0) return;
            const b = body.bars;
            setQuotes((q) => ({
              ...q,
              [t]: { last: b[b.length - 1].close, prev: b.length > 1 ? b[b.length - 2].close : null },
            }));
          })
          .catch(() => undefined);
      });
    load();
    const id = window.setInterval(load, 15000);
    return () => {
      cancelled = true;
      window.clearInterval(id);
    };
  }, [active]);

  function addCurrent() {
    setLists((all) =>
      all.map((l) => (l.name === active.name && !l.tickers.includes(symbol) ? { ...l, tickers: [...l.tickers, symbol] } : l)),
    );
  }

  function remove(t: string) {
    setLists((all) => all.map((l) => (l.name === active.name ? { ...l, tickers: l.tickers.filter((x) => x !== t) } : l)));
  }

  function newList() {
    const name = window.prompt("Name the new watchlist");
    const trimmed = name?.trim();
    if (!trimmed || trimmed.length > 80 || lists.some((l) => l.name === trimmed)) return;
    setLists((all) => [...all, { name: trimmed, tickers: [] }]);
    setActiveName(trimmed);
  }

  return (
    <section aria-labelledby="watchlist-title" className="border-b border-border p-3">
      <div className="flex items-center justify-between gap-2">
        <h2 id="watchlist-title" className="text-sm font-semibold">
          Watchlist
        </h2>
        <div className="flex gap-2 text-xs">
          <button type="button" onClick={addCurrent} disabled={active.tickers.includes(symbol)} className="text-accent hover:underline disabled:opacity-40">
            Add {symbol}
          </button>
          <button type="button" onClick={newList} className="text-text-muted hover:text-text">
            New list
          </button>
        </div>
      </div>
      <label className="sr-only" htmlFor="watchlist-select">
        Watchlist
      </label>
      <select
        id="watchlist-select"
        value={active.name}
        onChange={(e) => setActiveName(e.target.value)}
        className="mt-2 h-8 w-full rounded-sm border border-border-input bg-bg px-2 text-sm text-text"
      >
        {lists.map((l) => (
          <option key={l.name} value={l.name}>
            {l.name}
          </option>
        ))}
      </select>
      {active.tickers.length === 0 ? (
        <p className="mt-3 text-xs text-text-muted">No symbols in this list. Open a chart and choose Add.</p>
      ) : (
        <table className="mt-3 w-full text-xs">
          <caption className="sr-only">Quotes for {active.name}. Delayed daily closes.</caption>
          <thead>
            <tr className="text-left text-text-muted">
              <th scope="col" className="pb-1 font-normal">Symbol</th>
              <th scope="col" className="pb-1 text-right font-normal">Last</th>
              <th scope="col" className="pb-1 text-right font-normal">Change</th>
              <th scope="col" className="pb-1"><span className="sr-only">Actions</span></th>
            </tr>
          </thead>
          <tbody>
            {active.tickers.map((t) => {
              const q = quotes[t];
              const pct = q ? changePct(q.prev, q.last) : null;
              return (
                <tr key={t} className="border-t border-border">
                  <td className="py-1.5">
                    <button type="button" onClick={() => onOpen(t)} className="font-mono text-text hover:underline">
                      {t}
                    </button>
                  </td>
                  <td className="py-1.5 text-right font-mono">{q ? formatPrice(q.last) : "…"}</td>
                  <td className="py-1.5 text-right font-mono">
                    {pct === null ? (
                      "—"
                    ) : (
                      <span className={pct >= 0 ? "text-chart-up" : "text-chart-down"}>
                        {pct >= 0 ? "▲" : "▼"} {Math.abs(pct).toFixed(2)}%
                      </span>
                    )}
                  </td>
                  <td className="py-1.5 text-right">
                    <button type="button" onClick={() => remove(t)} className="text-text-muted hover:text-danger" aria-label={`Remove ${t} from ${active.name}`}>
                      ✕
                    </button>
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
      )}
    </section>
  );
}

function AlertsPanel({
  symbol,
  lastClose,
  alerts,
  onAdd,
  onCancel,
  onRemove,
}: {
  symbol: string;
  lastClose: number | null;
  alerts: PriceAlert[];
  onAdd: (direction: "above" | "below", price: number) => string | null;
  onCancel: (id: string) => void;
  onRemove: (id: string) => void;
}) {
  const [direction, setDirection] = useState<"above" | "below">("above");
  const [price, setPrice] = useState("");
  const [error, setError] = useState<string | null>(null);

  function submit(e: React.FormEvent) {
    e.preventDefault();
    const value = Number(price);
    if (price.trim() === "" || !Number.isFinite(value)) {
      setError("Enter a price.");
      return;
    }
    const problem = onAdd(direction, value);
    setError(problem);
    if (!problem) setPrice("");
  }

  return (
    <section aria-labelledby="alerts-title" className="p-3">
      <h2 id="alerts-title" className="text-sm font-semibold">
        Price alerts · {symbol}
      </h2>
      <form onSubmit={submit} className="mt-2 flex flex-wrap items-end gap-2">
        <label className="flex flex-col text-xs text-text-muted">
          When price
          <select
            value={direction}
            onChange={(e) => setDirection(e.target.value as "above" | "below")}
            className="mt-1 h-8 rounded-sm border border-border-input bg-bg px-2 text-sm text-text"
          >
            <option value="above">crosses above</option>
            <option value="below">crosses below</option>
          </select>
        </label>
        <label className="flex flex-col text-xs text-text-muted">
          Price
          <input
            type="number"
            step="any"
            inputMode="decimal"
            value={price}
            onChange={(e) => setPrice(e.target.value)}
            placeholder={lastClose ? formatPrice(lastClose) : ""}
            className="mt-1 h-8 w-28 rounded-sm border border-border-input bg-bg px-2 font-mono text-sm text-text placeholder:text-text-muted"
          />
        </label>
        <button type="submit" className="h-8 rounded-sm bg-accent px-3 text-xs font-semibold text-on-accent">
          Create
        </button>
      </form>
      {error && (
        <p role="alert" className="mt-2 text-xs text-danger">
          {error}
        </p>
      )}
      <p className="mt-2 text-xs text-text-muted">Alerts are checked when the chart refreshes, while this page is open.</p>
      <ul className="mt-3 space-y-2">
        {alerts.length === 0 && <li className="text-xs text-text-muted">No alerts for {symbol}.</li>}
        {alerts.map((a) => (
          <li key={a.id} className="flex items-center justify-between gap-2 text-xs">
            <span>
              {a.direction === "above" ? "Above" : "Below"} <span className="font-mono">{formatPrice(a.price)}</span>
              <span className="ms-2 text-text-muted">{statusLabel(a)}</span>
            </span>
            {a.status === "active" ? (
              <button type="button" onClick={() => onCancel(a.id)} className="text-text-muted hover:text-text">
                Cancel
              </button>
            ) : (
              <button type="button" onClick={() => onRemove(a.id)} className="text-text-muted hover:text-danger">
                Remove
              </button>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

function statusLabel(a: PriceAlert): string {
  if (a.status === "active") return "active";
  if (a.status === "cancelled") return "cancelled";
  return a.triggeredPrice !== undefined ? `triggered at ${formatPrice(a.triggeredPrice)}` : "triggered";
}

