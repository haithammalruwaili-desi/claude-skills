// Maps the design tokens (tokens.css) into Tailwind. Components use
// bg-surface, text-muted, border-border, never raw hex.
import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["selector", '[data-theme="dark"]'],
  content: ["./app/**/*.{ts,tsx}", "./components/**/*.{ts,tsx}", "./lib/**/*.{ts,tsx}"],
  theme: {
    extend: {
      colors: {
        bg: "var(--color-bg)",
        surface: "var(--color-surface)",
        border: "var(--color-border)",
        "border-input": "var(--color-border-input)",
        text: "var(--color-text)",
        "text-muted": "var(--color-text-muted)",
        accent: "var(--color-accent)",
        "on-accent": "var(--color-on-accent)",
        focus: "var(--color-focus)",
        danger: "var(--color-danger)",
        success: "var(--color-success)",
        warning: "var(--color-warning)",
        "chart-up": "var(--color-chart-up)",
        "chart-down": "var(--color-chart-down)",
        "chart-grid": "var(--color-chart-grid)",
        "chart-axis-text": "var(--color-chart-axis-text)",
      },
      fontFamily: {
        sans: ["var(--font-sans)"],
        mono: ["var(--font-mono)"],
      },
      borderRadius: {
        sm: "var(--radius-sm)",
        md: "var(--radius-md)",
        lg: "var(--radius-lg)",
      },
      boxShadow: {
        card: "var(--shadow-card)",
        pop: "var(--shadow-pop)",
      },
      transitionDuration: {
        fast: "120ms",
        base: "200ms",
      },
      height: {
        header: "var(--layout-header)",
      },
      width: {
        "toolbar-left": "var(--layout-toolbar-left)",
        "sidebar-right": "var(--layout-sidebar-right)",
      },
      maxWidth: {
        content: "var(--layout-max-content)",
      },
    },
  },
  plugins: [],
};

export default config;
