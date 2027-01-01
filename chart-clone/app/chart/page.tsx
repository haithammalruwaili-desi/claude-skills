import ChartView from "@/components/ChartView";
import { isInterval, type Interval } from "@/lib/bars";

// /chart?symbol=DEMO-ALPHA&interval=1d
export default function ChartPage({ searchParams }: { searchParams: { symbol?: string; interval?: string } }) {
  const symbol = searchParams.symbol ?? "DEMO-ALPHA";
  const interval: Interval = searchParams.interval && isInterval(searchParams.interval) ? searchParams.interval : "1d";
  return (
    <div className="h-full">
      <ChartView initialSymbol={symbol} initialInterval={interval} />
    </div>
  );
}
