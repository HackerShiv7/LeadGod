"use client";
import { useEffect, useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import { ChevronRight, LogOut, Menu, Moon, Sun } from "lucide-react";
import { ParticleField } from "@/components/marketing/particle-field";
import { Sidebar } from "./sidebar";
import { ALL_ITEMS } from "./nav-config";

type Co = { id: string; name: string };

export function Shell({ name, companies, activeId, userName, isGuest, switchCompany, signOut, children }: {
  name: string; companies: Co[]; activeId: string | null; userName: string; isGuest: boolean;
  switchCompany: (fd: FormData) => Promise<void>; signOut: () => Promise<void>; children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [theme, setTheme] = useState<"dark" | "light">("dark");
  const path = usePathname();

  useEffect(() => { setTheme(document.documentElement.dataset.theme === "light" ? "light" : "dark"); }, []);
  const toggle = () => {
    const t = theme === "dark" ? "light" : "dark";
    setTheme(t); document.documentElement.dataset.theme = t; localStorage.setItem("lp-theme", t);
  };

  const here = ALL_ITEMS.find((i) => (i.href === "/app" ? path === "/app" : path.startsWith(i.href)));
  const crumbs = [{ label: "Home", href: "/" }, { label: "Dashboard", href: "/app" }, ...(here && here.href !== "/app" ? [{ label: here.label, href: here.href }] : [])];
  const rest = here ? path.slice(here.href.length).split("/").filter(Boolean) : [];

  return (
    <div className="app-body flex min-h-screen">
      <ParticleField subtle />
      <Sidebar name={name} open={open} onClose={() => setOpen(false)} />
      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-30 flex h-14 items-center gap-3 border-b border-line bg-bg/80 px-4 backdrop-blur lg:px-6">
          <button className="grid h-10 w-10 place-items-center rounded-lg text-muted hover:bg-raised lg:hidden" onClick={() => setOpen(true)} aria-label="Open navigation"><Menu className="h-5 w-5" /></button>
          <nav aria-label="Breadcrumb" className="hidden min-w-0 items-center gap-1 text-sm text-muted sm:flex">
            {crumbs.map((c, i) => (
              <span key={c.href} className="flex items-center gap-1">
                {i > 0 && <ChevronRight className="h-3.5 w-3.5" />}
                {i === crumbs.length - 1 && rest.length === 0 ? <span className="font-medium text-fg">{c.label}</span> : <Link href={c.href} className="hover:text-fg">{c.label}</Link>}
              </span>
            ))}
            {rest.length > 0 && <><ChevronRight className="h-3.5 w-3.5" /><span className="font-medium capitalize text-fg">{rest[rest.length - 1].length > 20 ? "Details" : rest[rest.length - 1].replace(/-/g, " ")}</span></>}
          </nav>
          <div className="ml-auto flex items-center gap-2">
            {isGuest && <Link href="/sign-up?claim=1" className="hidden h-9 items-center rounded-lg bg-accent px-3 text-sm font-medium text-white hover:opacity-90 sm:flex">Create account</Link>}
            {companies.length > 0 && (
              <form action={switchCompany}>
                <label className="sr-only" htmlFor="co-switch">Active company</label>
                <select id="co-switch" name="companyId" defaultValue={activeId ?? ""} onChange={(e) => e.currentTarget.form?.requestSubmit()}
                  className="h-9 max-w-[11rem] rounded-lg border border-line bg-surface px-2.5 text-sm text-fg focus:border-accent focus:outline-none">
                  {companies.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}
                </select>
              </form>
            )}
            <button onClick={toggle} className="grid h-9 w-9 place-items-center rounded-lg text-muted hover:bg-raised hover:text-fg" aria-label={`Switch to ${theme === "dark" ? "light" : "dark"} mode`}>
              {theme === "dark" ? <Sun className="h-4 w-4" /> : <Moon className="h-4 w-4" />}
            </button>
            <form action={signOut}>
              <button className="flex h-9 items-center gap-2 rounded-lg px-2 text-sm text-muted hover:bg-raised hover:text-fg" title={`Sign out ${userName}`}><LogOut className="h-4 w-4" /><span className="hidden md:inline">Sign out</span></button>
            </form>
          </div>
        </header>
        <main className="mx-auto w-full max-w-[1200px] flex-1 px-4 py-6 lg:px-8 lg:py-8">{children}</main>
      </div>
    </div>
  );
}
