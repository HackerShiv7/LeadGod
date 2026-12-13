"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight, Globe2 } from "lucide-react";
import { STATIC_SITE, startHref } from "@/lib/site-links";

/** Slim "enter your website" strip shown above the header on every marketing page. */
export function UrlBar() {
  const [site, setSite] = useState("");
  const router = useRouter();
  return (
    <form
      {...(STATIC_SITE ? { onSubmit: (e: React.FormEvent) => { e.preventDefault(); router.push(startHref(site.trim())); } } : { method: "post", action: "/api/start" })}
      className="border-b border-ink/10 bg-ink text-paper"
    >
      <div className="mx-auto flex max-w-6xl items-center gap-3 px-5 py-2">
        <span className="hidden items-center gap-2 text-xs text-paper/70 sm:flex"><Globe2 className="h-3.5 w-3.5" />Enter your website. AI agents research your market and find your first customers.</span>
        <label className="sr-only" htmlFor="top-site">Your website</label>
        <input id="top-site" name="site" value={site} onChange={(e) => setSite(e.target.value)} inputMode="url" autoComplete="url" placeholder="yourcompany.com"
          className="h-9 min-w-0 flex-1 rounded-lg bg-paper/10 px-3 text-sm text-paper placeholder:text-paper/45 focus:bg-paper/15 focus:outline-none focus-visible:ring-2 focus-visible:ring-brand-400 sm:max-w-xs" />
        <button className="inline-flex h-9 shrink-0 items-center gap-1.5 rounded-lg bg-paper px-3.5 text-sm font-medium text-ink transition active:scale-[.97] hover:bg-brand-100">
          Analyze <ArrowRight className="h-3.5 w-3.5" />
        </button>
      </div>
    </form>
  );
}
