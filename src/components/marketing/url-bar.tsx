"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe2, Loader2 } from "lucide-react";
import { STATIC_SITE, startHref } from "@/lib/site-links";

/** Slim "enter your website" strip shown above the header on every marketing page. */
export function UrlBar() {
  const [site, setSite] = useState("");
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  return (
    <form
      {...(STATIC_SITE ? { onSubmit: (e: React.FormEvent) => { e.preventDefault(); setBusy(true); router.push(startHref(site.trim())); } } : { method: "post", action: "/api/start", onSubmit: () => setBusy(true) })}
      className="border-b border-fg/10 bg-mk text-fg"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-2">
        <span className="hidden items-center gap-2 text-xs text-fg/70 sm:flex"><Globe2 className="h-3.5 w-3.5" />Enter your website. AI agents research your market and find your first customers.</span>
        <label className="sr-only" htmlFor="top-site">Your website</label>
        <input id="top-site" name="site" value={site} onChange={(e) => setSite(e.target.value)} inputMode="url" autoComplete="url" placeholder="yourcompany.com"
          className="h-9 min-w-0 flex-1 rounded-lg bg-fg/10 px-3 text-sm text-fg placeholder:text-fg/45 focus:bg-fg/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:max-w-xs" />
        <button className="btn-fx inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-pop px-3.5 text-sm font-semibold text-pop-fg transition active:scale-[.97] hover:opacity-90">
          {busy ? "Starting…" : "Analyze"} {busy ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden /> : <ArrowRight className="btn-arrow h-3.5 w-3.5" />}
        </button>
      </div>
    </form>
  );
}
