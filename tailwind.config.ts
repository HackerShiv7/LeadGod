import type { Config } from "tailwindcss";

const config: Config = {
  darkMode: ["class", '[data-theme="dark"]'],
  content: ["./src/**/*.{ts,tsx}"],
  theme: {
    extend: {
      fontFamily: {
        sans: ["var(--font-geist-sans)", "ui-sans-serif", "system-ui", "sans-serif"],
        mono: ["var(--font-geist-mono)", "ui-monospace", "monospace"],
        serif: ["var(--font-serif)", "Georgia", "serif"],
      },
      colors: {
        // marketing palette
        paper: { DEFAULT: "#F7F4EC", 2: "#EFEBE0", 3: "#E6E1D3" },
        ink: { DEFAULT: "#14110F", 2: "#3A3631", 3: "#6E675E", 4: "#9C958A" },
        brand: { DEFAULT: "#5B47F5", 600: "#4A37E0", 400: "#8B7BFF", 100: "#E9E5FF", 50: "#F3F1FF" },
        // app palette (CSS variables so light/dark flips in one place)
        bg: "rgb(var(--bg) / <alpha-value>)",
        surface: "rgb(var(--surface) / <alpha-value>)",
        raised: "rgb(var(--raised) / <alpha-value>)",
        line: "rgb(var(--line) / <alpha-value>)",
        fg: "rgb(var(--fg) / <alpha-value>)",
        muted: "rgb(var(--muted) / <alpha-value>)",
        accent: "rgb(var(--accent) / <alpha-value>)",
        "accent-fg": "rgb(var(--accent-fg) / <alpha-value>)",
        pop: { DEFAULT: "rgb(var(--pop) / <alpha-value>)", fg: "rgb(var(--pop-fg) / <alpha-value>)" },
        mk: "rgb(var(--mk) / <alpha-value>)",
        page: "rgb(var(--page) / <alpha-value>)",
        ok: "rgb(var(--ok) / <alpha-value>)",
        warn: "rgb(var(--warn) / <alpha-value>)",
        bad: "rgb(var(--bad) / <alpha-value>)",
        info: "rgb(var(--info) / <alpha-value>)",
      },
      borderRadius: { xl2: "1.25rem" },
      boxShadow: {
        soft: "0 1px 0 rgb(0 0 0 / 0.04), 0 8px 30px -12px rgb(20 17 15 / 0.18)",
        lift: "0 2px 0 rgb(0 0 0 / 0.03), 0 30px 80px -30px rgb(40 30 120 / 0.35)",
      },
      keyframes: {
        rise: { from: { opacity: "0", transform: "translateY(14px)" }, to: { opacity: "1", transform: "none" } },
        marquee: { from: { transform: "translateX(0)" }, to: { transform: "translateX(-50%)" } },
        pulseDot: { "0%,100%": { opacity: "1" }, "50%": { opacity: ".35" } },
        shimmer: { from: { backgroundPosition: "-200% 0" }, to: { backgroundPosition: "200% 0" } },
        float: { "0%,100%": { transform: "translateY(0)" }, "50%": { transform: "translateY(-8px)" } },
      },
      animation: {
        rise: "rise .7s cubic-bezier(.2,.7,.2,1) both",
        marquee: "marquee 38s linear infinite",
        pulseDot: "pulseDot 1.8s ease-in-out infinite",
        shimmer: "shimmer 1.6s linear infinite",
        float: "float 7s ease-in-out infinite",
      },
    },
  },
  plugins: [],
};
export default config;
