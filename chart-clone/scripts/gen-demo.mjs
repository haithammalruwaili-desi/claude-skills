// Writes synthetic daily OHLCV demo data to data/demo/*.csv and data/symbols.json.
// The prices are random walks from a fixed seed. They are NOT real market prices.
// Run: node scripts/gen-demo.mjs
import { writeFileSync, mkdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const root = join(dirname(fileURLToPath(import.meta.url)), "..");
const out = join(root, "data", "demo");
mkdirSync(out, { recursive: true });

// Small seeded PRNG (mulberry32), so the files are identical on every run.
function rng(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

const SYMBOLS = [
  { ticker: "DEMO-ALPHA", name: "Demo Alpha (synthetic)", start: 42.5, drift: 0.0004, vol: 0.018, seed: 11 },
  { ticker: "DEMO-BETA", name: "Demo Beta (synthetic)", start: 118, drift: -0.0002, vol: 0.022, seed: 23 },
  { ticker: "DEMO-GAMMA", name: "Demo Gamma (synthetic)", start: 7.8, drift: 0.0007, vol: 0.03, seed: 37 },
];

const START = Date.UTC(2024, 0, 2);
const DAYS = 520; // about two years of calendar days, weekends skipped

function round(x) {
  return Math.round(x * 100) / 100;
}

for (const s of SYMBOLS) {
  const rand = rng(s.seed);
  const lines = ["date,open,high,low,close,volume"];
  let prevClose = s.start;
  for (let d = 0; d < DAYS; d++) {
    const ts = START + d * 86400000;
    const dow = new Date(ts).getUTCDay();
    if (dow === 0 || dow === 6) continue;
    const open = prevClose * (1 + (rand() - 0.5) * s.vol * 0.3);
    const close = open * (1 + s.drift + (rand() - 0.5) * 2 * s.vol);
    const high = Math.max(open, close) * (1 + rand() * s.vol * 0.6);
    const low = Math.min(open, close) * (1 - rand() * s.vol * 0.6);
    const volume = Math.round(500000 * (0.5 + rand()));
    const date = new Date(ts).toISOString().slice(0, 10);
    lines.push(
      [date, round(open), round(high), round(low), round(close), volume].join(","),
    );
    prevClose = close;
  }
  writeFileSync(join(out, `${s.ticker}.csv`), lines.join("\n") + "\n");
}

const index = SYMBOLS.map((s) => ({
  ticker: s.ticker,
  exchange: "DEMO",
  kind: "stock",
  currency: "USD",
  name: s.name,
  source: "csv",
}));
writeFileSync(join(root, "data", "symbols.json"), JSON.stringify(index, null, 2) + "\n");
console.log(`wrote ${SYMBOLS.length} synthetic symbols to data/demo/`);
