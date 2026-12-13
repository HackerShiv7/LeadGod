import type { Metadata } from "next";
import { headers } from "next/headers";
import { ArrowRight, Check, Lock, MapPin } from "lucide-react";
import { rateLimit } from "@/lib/auth/rate-limit";
import { readSite } from "@/lib/research/site";
import { planStrategy, researchMarket } from "@/lib/research/strategy";
import { HeroForm } from "@/components/marketing/hero-form";

export const metadata: Metadata = { title: "Analyze your website", robots: { index: false } };
export const dynamic = "force-dynamic";

const LOCKED = [
  ["Define campaign", "One campaign per audience cluster: who to reach, which job titles, and what to leave out."],
  ["Find potential customers", "Searches real businesses for each campaign, then reads every public website for buying signals."],
  ["Find decision makers", "Up to two named people per company, each with a source and a verified email."],
  ["Write emails", "A 3-step sequence per prospect, using only facts on file. You review every one."],
] as const;

const Card = ({ children }: { children: React.ReactNode }) => <li className="rounded-2xl border border-ink/10 bg-white/80 p-5 shadow-soft">{children}</li>;
const Chip = ({ children, tone = "brand" }: { children: React.ReactNode; tone?: "brand" | "ink" }) => <span className={`rounded-full px-3 py-1 text-xs ${tone === "brand" ? "bg-brand-50 font-medium text-brand-600" : "bg-ink/5 text-ink-2"}`}>{children}</span>;
const Tag = ({ children }: { children: React.ReactNode }) => <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] uppercase tracking-wide text-ink-3">{children}</span>;

export default async function Start({ searchParams }: { searchParams: Promise<{ site?: string; err?: string; brief?: string }> }) {
  const { site, err, brief } = await searchParams;
  if (!site?.trim() && brief) {
    return (
      <section className="px-5 py-24 text-center">
        <h1 className="mx-auto max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">No website? <em className="font-serif font-normal italic text-brand">Tell us</em> what you sell.</h1>
        <p className="mx-auto mt-4 max-w-lg text-ink-3">Write a sentence or two: what you offer and who it is for. We use it in place of a website.</p>
        {err && <p role="alert" className="mx-auto mt-6 max-w-md rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <form method="post" action="/api/start" className="mx-auto mt-8 max-w-xl space-y-3 text-left">
          <label className="block text-sm font-medium" htmlFor="brief">Your business</label>
          <textarea id="brief" name="brief" required minLength={20} maxLength={1500} rows={5} placeholder="We run a cybersecurity training centre in Coimbatore that teaches ethical hacking to students and IT staff." className="w-full rounded-xl border border-ink/15 bg-white/80 p-4 text-base focus:border-brand focus:outline-none" />
          <label className="block text-sm font-medium" htmlFor="location">Where do you sell?</label>
          <input id="location" name="location" placeholder="Coimbatore, India" className="h-12 w-full rounded-xl border border-ink/15 bg-white/80 px-4 text-base focus:border-brand focus:outline-none" />
          <button className="btn-fx inline-flex h-11 w-full items-center justify-center gap-2 rounded-xl bg-ink font-medium text-paper transition active:scale-[.97] hover:bg-brand">Find My Leads <ArrowRight className="h-4 w-4" /></button>
        </form>
      </section>
    );
  }
  if (!site?.trim()) {
    return (
      <section className="px-5 py-24 text-center">
        <h1 className="mx-auto max-w-2xl text-4xl font-semibold tracking-tight sm:text-5xl">Start with your <em className="font-serif font-normal italic text-brand">website</em>.</h1>
        <p className="mx-auto mt-4 max-w-lg text-ink-3">That is all we need. The agents research your company, define campaigns and find your first customers on their own.</p>
        {err && <p role="alert" className="mx-auto mt-6 max-w-md rounded-lg border border-red-300 bg-red-50 px-3 py-2 text-sm text-red-700">{err}</p>}
        <div className="mt-8"><HeroForm /></div>
      </section>
    );
  }
  const ip = (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  if (!rateLimit(`start:${ip}`, 6, 10 * 60_000)) {
    return <section className="px-5 py-24 text-center"><h1 className="text-3xl font-semibold">Too many analyses just now</h1><p className="mt-3 text-ink-3">Please wait a few minutes and try again.</p></section>;
  }
  const s = await readSite(site);
  const r = await researchMarket(s);
  const place = s.location?.place ?? "";
  const strat = await planStrategy(s, r, place);
  const segs = strat.segments.slice(0, 3);
  const by = (b: string) => (b === "ai" ? "AI" : "Template (no AI key)");

  return (
    <section className="mx-auto max-w-4xl px-5 py-14 sm:py-20">
      <div className="text-xs font-semibold uppercase tracking-[.14em] text-brand">Your first agents finished, no questions asked</div>
      <h1 className="mt-3 text-4xl font-semibold tracking-tight sm:text-5xl">Here is what we learned about <span className="break-all font-serif font-normal italic text-brand">{s.domain}</span></h1>
      {!s.ok && <p className="mt-6 rounded-xl border border-ink/10 bg-white/70 p-4 text-ink-2">{s.note} You can still create an account and describe your business yourself.</p>}

      <ol className="mt-10 space-y-4">
        <Card>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-brand" />1 · Research your company<Tag>{s.ok ? "Public web" : "Not read"}</Tag></div>
          {s.ok && <div className="mt-2 text-base font-semibold">{s.name}</div>}
          <p className="mt-1 break-words text-sm text-ink-2">{r.description || "Not enough text on the site to summarise."}</p>
          {place && <p className="mt-3 flex items-center gap-1.5 text-sm text-ink-3"><MapPin className="h-4 w-4" />{place} <span className="text-ink-4">(from {s.location?.basis})</span></p>}
          {s.keywords.length > 0 && <div className="mt-3"><div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">Keywords found</div><div className="flex flex-wrap gap-2">{s.keywords.map((k) => <Chip key={k}>{k}</Chip>)}</div></div>}
          {(s.emails.length > 0 || s.socials.length > 0) && <p className="mt-3 break-words text-xs text-ink-3">{[...s.emails, ...s.phones].join(" · ")}{s.socials.length ? ` · ${s.socials.map((x) => new URL(x).hostname.replace(/^www\./, "")).join(", ")}` : ""}</p>}
        </Card>
        <Card>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-brand" />2 · Explore competitors<Tag>{by(strat.by)}</Tag></div>
          {strat.competitors.length ? <><p className="mt-2 text-sm text-ink-3">{strat.by === "ai" ? "Likely competitors (AI suggestions, verify them):" : "Named on your site:"}</p><div className="mt-2 flex flex-wrap gap-2">{strat.competitors.map((c) => <Chip key={c} tone="ink">{c}</Chip>)}</div></> : <p className="mt-2 text-sm text-ink-3">No competitors are named on your site. An AI key adds suggestions.</p>}
        {strat.searches.length > 0 && <div className="mt-4"><div className="mb-2 text-xs font-medium uppercase tracking-wide text-ink-3">How buyers search</div><div className="flex flex-wrap gap-2">{strat.searches.map((q) => <Chip key={q} tone="ink">{q}</Chip>)}</div></div>}
        </Card>
        <Card>
          <div className="flex flex-wrap items-center gap-2 text-sm font-medium"><Check className="h-4 w-4 text-brand" />3 · Find proper audience<Tag>{by(strat.by)}</Tag></div>
          {segs.length ? <>
            <p className="mt-2 break-words text-sm text-ink-2">{strat.icp}</p>
            <ul className="mt-3 space-y-2">{segs.map((x) => <li key={x.industry} className="rounded-xl border border-ink/10 bg-paper/60 px-4 py-3 text-sm"><b className="font-medium">{x.name}</b><span className="text-ink-3"> · {x.pain ? `Pain: ${x.pain}` : x.rationale}</span></li>)}</ul>
          </> : <p className="mt-2 text-sm text-ink-3">The site did not say clearly who you sell to. You can set a target on the pipeline page.</p>}
        </Card>
        {LOCKED.map(([t, d], i) => (
          <li key={t} className="rounded-2xl border border-dashed border-ink/15 bg-white/40 p-5">
            <div className="flex items-center gap-2 text-sm font-medium text-ink-2"><Lock className="h-4 w-4 text-ink-4" />{i + 4} · {t}</div>
            <p className="mt-2 text-sm text-ink-3">{d}</p>
          </li>
        ))}
      </ol>

      <div className="band mt-10 rounded-2xl bg-ink p-6 text-paper sm:flex sm:items-center sm:justify-between sm:gap-6">
        <div><div className="text-lg font-semibold">Run every step automatically</div><p className="mt-1 text-sm text-paper/65">No account needed. You only sign in when you want to send. Drafts only: nothing is sent until you click “Create and Start Campaign”.</p></div>
        <form method="post" action="/api/start"><input type="hidden" name="site" value={s.domain} /><button className="mt-4 inline-flex h-12 shrink-0 items-center gap-2 rounded-xl bg-paper px-6 font-medium text-ink transition active:scale-[.97] hover:bg-brand-100 sm:mt-0">Run all steps <ArrowRight className="h-4 w-4" /></button></form>
      </div>
    </section>
  );
}
