import Link from "next/link";
import { getBars, searchSymbols } from "@/lib/data";
import { screen, type ScreenRow } from "@/lib/screener";
import { formatPrice } from "@/lib/render";

export const dynamic = "force-dynamic";

// /screener?min=2  shows symbols whose last daily change is at least 2% in either direction.
export default async function ScreenerPage({ searchParams }: { searchParams: { min?: string } }) {
  const raw = Number(searchParams.min ?? "0");
  const min = Number.isFinite(raw) && raw >= 0 && raw <= 100 ? raw : 0;

  const settled = await Promise.all(
    searchSymbols("", 500).map(async (s) => {
      const r = await getBars(s.ticker, "1d");
      if (!r.ok || r.data.bars.length === 0) return null;
      const b = r.data.bars;
      const row: ScreenRow = { ticker: s.ticker, name: s.name, last: b[b.length - 1].close, prev: b.length > 1 ? b[b.length - 2].close : null };
      return row;
    }),
  );
  const rows = settled.filter((r): r is ScreenRow => r !== null);
  const failed = settled.length - rows.length;
  const results = screen(rows, min);

  return (
    <div className="mx-auto h-full max-w-content overflow-y-auto p-6">
      <h1 className="text-xl font-semibold">Screener</h1>
      <p className="mt-1 text-sm text-text-muted">Last daily change. Prices are delayed, from Yahoo Finance.{failed > 0 ? ` ${failed} symbol(s) could not be loaded and are left out.` : ""}</p>

      <form method="get" className="mt-4 flex items-end gap-3">
        <label className="flex flex-col text-xs text-text-muted">
          Minimum change (%)
          <input
            name="min"
            type="number"
            min={0}
            max={100}
            step="0.1"
            defaultValue={min}
            className="mt-1 h-9 w-32 rounded-sm border border-border-input bg-bg px-2 font-mono text-sm text-text"
          />
        </label>
        <button type="submit" className="h-9 rounded-sm bg-accent px-4 text-sm font-semibold text-on-accent">
          Apply
        </button>
      </form>

      <p className="mt-4 text-sm text-text-muted" aria-live="polite">
        {results.length} {results.length === 1 ? "symbol" : "symbols"}
      </p>
      {results.length === 0 ? (
        <p className="mt-4 text-sm text-text-muted">No symbol moved by at least {min}% on the last day.</p>
      ) : (
        <table className="mt-3 w-full text-sm">
          <thead>
            <tr className="border-b border-border text-left text-text-muted">
              <th scope="col" className="py-2 font-normal">Symbol</th>
              <th scope="col" className="py-2 font-normal">Name</th>
              <th scope="col" className="py-2 text-right font-normal">Last</th>
              <th scope="col" className="py-2 text-right font-normal">Change</th>
            </tr>
          </thead>
          <tbody>
            {results.map((r) => (
              <tr key={r.ticker} className="border-b border-border">
                <td className="py-2">
                  <Link href={`/chart?symbol=${encodeURIComponent(r.ticker)}`} className="font-mono text-accent hover:underline">
                    {r.ticker}
                  </Link>
                </td>
                <td className="py-2 text-text-muted">{r.name}</td>
                <td className="py-2 text-right font-mono">{formatPrice(r.last)}</td>
                <td className="py-2 text-right font-mono">
                  {r.changePct === null ? (
                    "—"
                  ) : (
                    <span className={r.changePct >= 0 ? "text-chart-up" : "text-chart-down"}>
                      {r.changePct >= 0 ? "+" : ""}
                      {r.changePct.toFixed(2)}%
                    </span>
                  )}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}
    </div>
  );
}
