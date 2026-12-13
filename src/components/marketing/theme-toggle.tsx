"use client";
import { useEffect, useState } from "react";
import { Moon, Sun } from "lucide-react";

/** Bright / dark switch for the marketing site. Shares the "lp-theme" key with the app, so the choice carries over. */
export function ThemeToggle() {
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  useEffect(() => { setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"); }, []);
  const toggle = () => {
    const t = theme === "dark" ? "light" : "dark";
    setTheme(t);
    document.documentElement.dataset.theme = t;
    try { localStorage.setItem("lp-theme", t); } catch {}
  };
  return (
    <button onClick={toggle} aria-label={`Switch to ${theme === "dark" ? "bright" : "dark"} mode`} className="grid h-10 w-10 place-items-center rounded-lg text-fg/70 transition hover:bg-fg/10 hover:text-fg active:scale-[.97]">
      {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
    </button>
  );
}
