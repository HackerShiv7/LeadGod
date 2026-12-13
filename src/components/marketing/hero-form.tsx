"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Loader2 } from "lucide-react";
import { LINK_START, STATIC_SITE, startHref } from "@/lib/site-links";
import { Magnetic } from "./magnetic";

export function HeroForm({ dark = false }: { dark?: boolean }) {
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <div className="mx-auto w-full max-w-2xl">
    <form
      // Live app: a plain form POST that starts all steps without an account. Static build: just point to the app page.
      {...(STATIC_SITE ? { onSubmit: (e: React.FormEvent) => { e.preventDefault(); setBusy(true); router.push(startHref(site.trim())); } } : { method: "post", action: "/api/start", onSubmit: () => setBusy(true) })}
      className={dark ? "flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-fg/15 bg-fg/[.07] p-3 shadow-[0_20px_60px_-20px_rgba(200,255,61,.25)] backdrop-blur" : "flex w-full max-w-2xl flex-col gap-3 rounded-2xl border border-ink/10 bg-white/80 p-3 shadow-soft backdrop-blur"}
    >
      <label className="sr-only" htmlFor="hero-site">Your website</label>
      <input
        id="hero-site"
        name="site"
        value={site}
        onChange={(e) => setSite(e.target.value)}
        inputMode="url"
        autoComplete="url"
        placeholder="yourcompany.com"
        className={dark ? "h-14 min-w-0 flex-1 rounded-xl bg-transparent px-5 text-lg text-fg placeholder:text-fg/40 focus:outline-none" : "h-14 min-w-0 flex-1 rounded-xl bg-transparent px-5 text-lg text-ink placeholder:text-ink-4 focus:outline-none"}
      />
      <Magnetic className="block w-full">
      <button className={dark ? "btn-fx btn-pulse group inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-pop px-6 text-[15px] font-semibold text-pop-fg transition active:scale-[.97] hover:opacity-90" : "group inline-flex h-11 items-center justify-center gap-2 rounded-xl bg-ink px-6 text-[15px] font-medium text-paper transition active:scale-[.97] hover:bg-brand"}>
        {busy ? "Starting…" : "Find My Leads"}
        {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <ArrowRight className="btn-arrow h-4 w-4" />}
      </button>
      </Magnetic>
    </form>
    <a href={`${LINK_START}${LINK_START.includes("?") ? "&" : "?"}brief=1`} className={dark ? "mt-3 inline-block text-sm text-fg/60 underline-offset-4 hover:text-fg hover:underline" : "mt-3 inline-block text-sm text-ink-3 underline-offset-4 hover:underline"}>No website? Describe your business instead</a>
    </div>
  );
}
