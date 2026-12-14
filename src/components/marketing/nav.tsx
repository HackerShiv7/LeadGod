"use client";
import { LINK_SIGN_IN, LINK_SIGN_UP } from "@/lib/site-links";
import Link from "next/link";
import { useState } from "react";
import { Menu, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { UrlBar } from "./url-bar";
import { ThemeToggle } from "./theme-toggle";

export const Logo = ({ name = "LeadGod" }: { name?: string; dark?: boolean }) => (
  <Link href="/" className="flex items-center gap-2.5 font-semibold tracking-tight">
    <span className="grid h-7 w-7 place-items-center rounded-lg bg-pop text-pop-fg">
      <svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" /></svg>
    </span>
    <span className="text-fg">{name}</span>
  </Link>
);

const links = [
  ["Product", "/#product"],
  ["Pipeline", "/#pipeline"],
  ["How it works", "/#how"],
  ["Features", "/#features"],
  ["Pricing", "/#pricing"],
] as const;

export function Nav({ name }: { name: string }) {
  const [open, setOpen] = useState(false);
  return (
    <header className={cn("sticky top-0 z-50 transition-colors", "border-b border-fg/10 bg-mk/95 backdrop-blur-md")}>
      <UrlBar />
      <div className="mx-auto flex h-16 max-w-6xl items-center justify-between px-5">
        <Logo name={name} dark />
        <nav aria-label="Primary" className="hidden items-center gap-1 md:flex">
          {links.map(([l, h]) => (
            <Link key={l} href={h} className="rounded-lg px-3 py-2 text-sm text-fg/65 transition hover:bg-white/10 hover:text-fg">{l}</Link>
          ))}
        </nav>
        <div className="hidden items-center gap-2 md:flex">
          <ThemeToggle />
          <Link href={LINK_SIGN_IN} className="rounded-lg px-3 py-2 text-sm text-fg/65 hover:text-fg">Sign in</Link>
          <Link href={LINK_SIGN_UP} className="btn-fx rounded-lg bg-pop px-4 py-2 text-sm font-semibold text-pop-fg transition hover:opacity-90 active:scale-[.97]">Get started</Link>
        </div>
        <div className="flex items-center gap-1 md:hidden">
          <ThemeToggle />
          <button aria-label={open ? "Close menu" : "Open menu"} aria-expanded={open} onClick={() => setOpen(!open)} className="grid h-11 w-11 place-items-center rounded-lg text-fg ">
            {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
          </button>
        </div>
      </div>
      {open && (
        <div className="border-t border-fg/10 bg-mk px-5 pb-5 md:hidden">
          {links.map(([l, h]) => (
            <Link key={l} href={h} onClick={() => setOpen(false)} className="block py-3 text-base text-fg/75">{l}</Link>
          ))}
          <div className="mt-2 flex items-center gap-2">
            <Link href={LINK_SIGN_IN} className="flex-1 rounded-lg border border-fg/20 py-3 text-center text-sm text-fg">Sign in</Link>
            <Link href={LINK_SIGN_UP} className="flex-1 rounded-lg bg-pop py-3 text-center text-sm font-semibold text-pop-fg">Get started</Link>
          </div>
        </div>
      )}
    </header>
  );
}
