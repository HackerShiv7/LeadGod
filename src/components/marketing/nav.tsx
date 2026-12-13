"use client";
import { LINK_SIGN_IN, LINK_SIGN_UP } from "@/lib/site-links";
import Link from "next/link";
import { useEffect, useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { UrlBar } from "./url-bar";

export const Logo = ({ name = "LeadGod", dark = false }: { name?: string; dark?: boolean }) => (
  <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
    <span className="grid h-7 w-7 place-items-center rounded-lg bg-ink text-paper">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" /></svg>
    </span>
    <span className={dark ? "text-paper" : "text-ink"}>{name}</span>
  </Link>
);

const links = [
  ["Product", "/#product"],
  ["Pipeline", "/#pipeline"],
  ["How it works", "/#how"],
  ["Features", "/#features"],
  ["Pricing", "/#pricing"],
  ["Documentation", "/docs"],
] as const;

export function Nav({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  const [stuck, setStuck] = useState(false);
  useEffect(() => {
    const f = () => setStuck(window.scrollY > 8);
    f();
    window.addEventListener("scroll", f, { passive: true });
    return () => window.removeEventListener("scroll", f);
  }, []);
  return (
    <header className={cn("sticky top-0 z-50 transition-colors", stuck ? "border-b border-ink/10 bg-paper/85 backdrop-blur-md" : "bg-transparent")}>
      <UrlBar />
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Logo name={name} />
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links.map(([l, h]) => (
            <Link key={l} href={h} className="rounded-lg px-3 py-2 text-sm text-ink-2 transition hover:bg-ink/5 hover:text-ink">{l}</Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <Link href={LINK_SIGN_IN} className="rounded-lg px-3 py-2 text-sm text-ink-2 hover:text-ink">Sign in</Link>
          <Link href={LINK_SIGN_UP} className="rounded-lg bg-ink px-4 py-2 text-sm font-medium text-paper transition hover:bg-brand active:scale-[.97]">Get started</Link>
        </div>
        <button aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-lg md:hidden">
          {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
        </button>
      </div>
      {open && (
        <div className="border-t border-ink/10 bg-paper px-5 pb-5 md:hidden">
          {links.map(([l, h]) => (
            <Link key={l} href={h} onClick={() => setOpen(false)} className="block py-3 text-base text-ink-2">{l}</Link>
          ))}
          <div className="mt-2 flex gap-2">
            <Link href={LINK_SIGN_IN} className="flex-1 rounded-lg border border-ink/15 py-3 text-center text-sm">Sign in</Link>
            <Link href={LINK_SIGN_UP} className="flex-1 rounded-lg bg-ink py-3 text-center text-sm font-medium text-paper">Get started</Link>
          </div>
        </div>
      )}
    </header>
  );
}
