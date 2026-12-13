"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowRight } from "lucide-react";
import { STATIC_SITE, startHref } from "@/lib/site-links";

export function HeroForm() {
  const [site, setSite] = useState("");
  const router = useRouter();
  return (
    <form
      // Live app: a plain form POST that starts all steps without an account. Static build: just point to the app page.
      {...(STATIC_SITE ? { onSubmit: (e: React.FormEvent) => { e.preventDefault(); router.push(startHref(site.trim())); } } : { method: "post", action: "/api/start" })}
      className="mx-auto flex w-full max-w-xl flex-col gap-2 rounded-2xl border border-ink/10 bg-white/80 p-2 shadow-soft backdrop-blur sm:flex-row"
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
        className="h-12 flex-1 rounded-xl bg-transparent px-4 text-base text-ink placeholder:text-ink-4 focus:outline-none"
      />
      <button className="group inline-flex h-12 items-center justify-center gap-2 rounded-xl bg-ink px-6 text-[15px] font-medium text-paper transition active:scale-[.97] hover:bg-brand">
        Find My Leads
        <ArrowRight className="h-4 w-4 transition-transform group-hover:translate-x-0.5" />
      </button>
    </form>
  );
}
