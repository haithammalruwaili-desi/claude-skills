import { NextResponse } from "next/server";
import { getBars } from "@/lib/data";
import { isInterval } from "@/lib/bars";

export const dynamic = "force-dynamic";

const MAX_BARS = 5000; // architecture.md: 5000 bars per call

// GET /api/bars?symbol=&interval=&from=&to=   (from/to are epoch ms, UTC)
export function GET(req: Request) {
  const sp = new URL(req.url).searchParams;
  const symbol = sp.get("symbol") ?? "";
  const interval = sp.get("interval") ?? "1d";
  const from = sp.has("from") ? Number(sp.get("from")) : undefined;
  const to = sp.has("to") ? Number(sp.get("to")) : undefined;

  if (!symbol) return NextResponse.json({ error: "symbol is required" }, { status: 400 });
  if (!isInterval(interval)) {
    return NextResponse.json({ error: `unknown interval "${interval}"` }, { status: 400 });
  }
  if ((from !== undefined && !Number.isFinite(from)) || (to !== undefined && !Number.isFinite(to))) {
    return NextResponse.json({ error: "from and to must be epoch milliseconds" }, { status: 400 });
  }

  const result = getBars(symbol, interval, from, to);
  if (!result.ok) {
    return NextResponse.json({ error: result.message }, { status: result.status });
  }
  // Keep the most recent bars when the range is larger than the limit.
  const bars = result.data.bars.slice(-MAX_BARS);
  return NextResponse.json({ ...result.data, bars, truncated: result.data.bars.length > MAX_BARS });
}
