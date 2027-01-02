import type { Metadata } from "next";
import "./tokens.css";
import "./globals.css";

export const metadata: Metadata = {
  title: "Chart",
  description: "Interactive price charts",
};

// Dark is the default, because charts are read in dark for long sessions.
export default function RootLayout({ children }: { children: React.ReactNode }) {
  return (
    <html lang="en" data-theme="dark">
      <body className="flex h-screen flex-col">
        <header className="flex h-header shrink-0 items-center gap-4 border-b border-border px-4">
          <span className="text-sm font-semibold">Chart Clone</span>
          <nav aria-label="Main" className="flex gap-3 text-sm text-text-muted">
            <a className="rounded-sm px-2 py-1 hover:text-text focus-visible:ring-2 focus-visible:ring-focus" href="/chart">
              Chart
            </a>
            <a className="rounded-sm px-2 py-1 hover:text-text focus-visible:ring-2 focus-visible:ring-focus" href="/screener">
              Screener
            </a>
          </nav>
        </header>
        <main className="min-h-0 flex-1">{children}</main>
      </body>
    </html>
  );
}
