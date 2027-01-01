import { NextResponse } from "next/server";
import { searchSymbols } from "@/lib/data";

export const dynamic = "force-dynamic";

// GET /api/symbols?q=  (architecture.md: symbol search)
export function GET(req: Request) {
  const q = new URL(req.url).searchParams.get("q") ?? "";
  if (q.length > 64) {
    return NextResponse.json({ error: "query is too long" }, { status: 400 });
  }
  return NextResponse.json({ symbols: searchSymbols(q) });
}
