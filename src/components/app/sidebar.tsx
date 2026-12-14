"use client";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { X } from "lucide-react";
import { cn } from "@/lib/utils";
import { NAV } from "./nav-config";

export function Sidebar({ name, open, onClose }: { name: string; open: boolean; onClose: () => void }) {
  const path = usePathname();
  const active = (href: string, exact?: boolean) => (exact ? path === href : path === href || path.startsWith(href + "/"));
  return (
    <>
      {open && <div className="fixed inset-0 z-40 bg-black/50 lg:hidden" onClick={onClose} aria-hidden />}
      <aside className={cn("fixed inset-y-0 left-0 z-50 flex w-64 flex-col border-r border-line bg-surface/90 backdrop-blur transition-transform duration-200 lg:sticky lg:top-0 lg:h-screen lg:shrink-0 lg:translate-x-0", open ? "translate-x-0" : "-translate-x-full")} aria-label="Main">
        <div className="flex h-14 items-center justify-between px-4">
          <Link href="/app" className="flex items-center gap-2 font-semibold tracking-tight" onClick={onClose}>
            <span className="grid h-7 w-7 place-items-center rounded-lg bg-accent text-accent-fg"><svg viewBox="0 0 24 24" className="h-4 w-4" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"><path d="M3 11.5 21 3l-8.5 18-2-7.5z" /></svg></span>
            <span className="truncate">{name}</span>
          </Link>
          <button className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-raised lg:hidden" onClick={onClose} aria-label="Close navigation"><X className="h-4 w-4" /></button>
        </div>
        <nav className="flex-1 space-y-5 overflow-y-auto px-3 pb-6 pt-2">
          {NAV.map((g) => (
            <div key={g.group}>
              <div className="px-2 pb-1.5 text-[11px] font-medium uppercase tracking-wider text-muted/80">{g.group}</div>
              {g.items.map((it) => {
                const on = active(it.href, it.exact);
                return (
                  <Link key={it.href} href={it.href} onClick={onClose} aria-current={on ? "page" : undefined}
                    className={cn("group flex h-9 items-center gap-2.5 rounded-lg px-2.5 text-[13.5px] transition-colors", on ? "bg-accent/12 font-medium text-fg" : "text-muted hover:bg-raised hover:text-fg")}>
                    <it.icon className={cn("h-4 w-4", on ? "text-accent" : "text-muted group-hover:text-fg")} />
                    {it.label}
                  </Link>
                );
              })}
            </div>
          ))}
        </nav>
      </aside>
    </>
  );
}
