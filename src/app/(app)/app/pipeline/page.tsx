import Link from "next/link";
import { and, asc, desc, eq, inArray, sql, gte } from "drizzle-orm";
import { Building2, CheckCircle2, Circle, Loader2, Mail, MapPin, MessageCircle, MinusCircle, Users, XCircle } from "lucide-react";
import { db, schema } from "@/lib/db";
import type { AgentStep } from "@/lib/db/schema";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, NoCompany } from "@/components/app/misc";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { removeKeyword, runPipeline } from "../actions/pipeline";
import { STEP_DEFS, type SegmentResult } from "@/lib/research/agents";
import { cn } from "@/lib/utils";
import { COUNTRIES } from "@/lib/app/country";
import { DraftPopup, LockedCountrySearch, Outreach, type Draft } from "@/components/app/outreach";
import { whatsappDraft } from "@/lib/copywriting/whatsapp-draft";
import { balance, billingOn } from "@/lib/billing/wallet";
import { DemoLinkButton } from "@/components/app/demo-link-button";
import { rateLead } from "../actions/feedback";
import { LiveTotals } from "@/components/app/live-totals";
import { GuestFeed } from "@/components/app/guest-feed";
import { maskText, PREVIEW, tierOf } from "@/lib/app/preview-gate";
import { canHaveWhatsApp, prettyPhone, toE164 } from "@/lib/whatsapp/phone";
import { CampaignCards, type CampaignCard } from "@/components/app/campaign-cards";

const BY: Record<string, string> = { ai: "AI", heuristic: "Template (AI unavailable)", "public-web": "Public web", demo: "Demo" };
const LINK: Partial<Record<AgentStep["key"], [string, string]>> = {
  read_site: ["/app/profile", "Edit profile"], campaign: ["/app/briefs", "See briefs"], prospects: ["/app/leads", "Open leads"], people: ["/app/people", "Open people"], emails: ["/app/campaigns", "Review campaigns"],
};

const Icon = ({ s, className = "h-5 w-5" }: { s: AgentStep["status"]; className?: string }) =>
  s === "done" ? <CheckCircle2 className={cn(className, "text-ok")} /> : s === "running" ? <Loader2 className={cn(className, "animate-spin text-accent")} /> :
  s === "failed" ? <XCircle className={cn(className, "text-bad")} /> : s === "skipped" ? <MinusCircle className={cn(className, "text-muted")} /> : <Circle className={cn(className, "text-muted/50")} />;
const Chips = ({ list }: { list: string[] }) => <div className="mt-2 flex flex-wrap gap-2">{list.map((c) => <span key={c} className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{c}</span>)}</div>;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Flashable & { tab?: string }> }) {
  const { company, session, ws } = await appContext();
  const guest = session.user.isGuest;
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const [last] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.companyId, company.id)).orderBy(desc(schema.agentRuns.createdAt)).limit(1);
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, company.id));
  const running = last?.status === "running" && Date.now() - last.createdAt.getTime() < 15 * 60_000;
  // Old runs saved with the earlier step names still render: we only look steps up by key.
  const steps: AgentStep[] = last?.steps.length ? last.steps : STEP_DEFS.map((s) => ({ ...s, status: "pending", detail: "" }));
  const step = (k: AgentStep["key"]) => steps.find((s) => s.key === k);
  const segs = ((step("emails")?.data?.segments ?? step("prospects")?.data?.segments ?? []) as SegmentResult[]);
  const briefIds = segs.map((s) => s.briefId);
  const campaignIds = segs.map((s) => s.campaignId).filter((x): x is string => !!x);
  const keywords = profile?.keywords?.length || step("read_site")?.status === "done" ? profile?.keywords ?? [] : step("read_site")?.chips ?? [];
  const place = profile?.targetRegions[0];
  const searches = (step("competitors")?.data?.searches ?? []) as string[];
  const traffic = (step("read_site")?.data?.traffic ?? null) as { rank: number | null } | null;
  const competitors = (step("competitors")?.data?.competitors ?? []) as { name: string; domain: string; url: string; scope: "city" | "state" | "country" | "continent"; place: string }[];
  // Runs saved before the six-audience update lack most of these fields, so fill in safe defaults.
  const campaigns: CampaignCard[] = ((step("campaign")?.data?.campaigns ?? []) as Partial<CampaignCard>[]).map((c) => ({
    name: c.name ?? "Audience", industry: c.industry ?? "", offer: c.offer ?? "", pain: c.pain ?? "", criteria: c.criteria ?? [], examples: c.examples ?? [],
    titles: c.titles ?? [], companySize: c.companySize ?? "", avoid: c.avoid ?? [], estCompanies: c.estCompanies ?? null, share: c.share ?? null, findable: Boolean(c.findable), estimated: Boolean(c.estimated),
  }));

  const DC = schema.discoveredCompanies;
  // An account sees only what the latest search found for the first time; earlier finds stay under Companies.
  const newOnly = !guest && last ? gte(DC.firstDiscoveredAt, last.createdAt) : undefined;
  const found = briefIds.length ? await db.select().from(DC).where(and(inArray(DC.briefId, briefIds), newOnly)).orderBy(sql`${DC.distanceKm} is null`, asc(DC.distanceKm), ...(guest ? [asc(DC.firstDiscoveredAt)] : [desc(DC.lastSeenAt)])).limit(guest ? PREVIEW.total : 40) : [];
  const people = briefIds.length ? await db.select({ c: schema.contacts, l: DC }).from(schema.contacts).innerJoin(DC, eq(DC.id, schema.contacts.discoveredCompanyId)).where(and(inArray(DC.briefId, briefIds), newOnly)).limit(40) : [];
  const CL = schema.campaignLeads;
  const drafts = campaignIds.length ? await db.select({ cl: CL, c: schema.contacts, l: DC }).from(CL)
    .innerJoin(schema.contacts, eq(schema.contacts.id, CL.contactId)).innerJoin(DC, eq(DC.id, schema.contacts.discoveredCompanyId))
    .where(and(inArray(CL.campaignId, campaignIds), newOnly)).limit(20) : [];
  const seqs = drafts.length ? await db.select().from(schema.emailSequences).where(and(inArray(schema.emailSequences.campaignLeadId, drafts.map((d) => d.cl.id)), eq(schema.emailSequences.step, 0))) : [];
  const seqOf = new Map(seqs.map((s) => [s.campaignLeadId, s]));
  // What the searches are doing right now, newest first, so a long step never looks frozen.
  const jobs = running && briefIds.length ? await db.select({ log: schema.discoveryJobs.log }).from(schema.discoveryJobs).where(inArray(schema.discoveryJobs.briefId, briefIds)) : [];
  const activityLines = jobs.flatMap((j) => j.log ?? []).filter((x) => !/^Planned |failed|No OpenStreetMap/i.test(x)).sort((a, b) => b.localeCompare(a)).slice(0, 8);
  const balancePaise = guest ? 0 : await balance(ws);
  // Who may send: a guest signs up first; a signed-in user needs money in the wallet (when payments are on).
  const wallet = guest ? { href: "/sign-up?claim=1&pay=1", guest: true } : billingOn() && balancePaise <= 0 ? { href: "/app/billing", guest: false } : null;
  const emailDrafts: Draft[] = drafts.map(({ cl, c, l }, i) => {
    const m = seqOf.get(cl.id);
    if (guest && tierOf(i) !== "open") return { id: cl.id, name: maskText(c.fullName), sub: "Unlock with an account", to: "", body: "", locked: true };
    return { id: cl.id, name: c.fullName, sub: [c.title, l.name].filter(Boolean).join(" · "), to: `${c.fullName} <${c.email}>`, subject: m?.subject ?? "", body: m?.body ?? "", href: `/app/campaigns/${cl.campaignId}` };
  }).filter((d) => d.locked || d.body);
  const seller = { name: company.name, offer: profile?.productsServices || profile?.description || "", usps: profile?.uniqueSellingPropositions ?? "", pain: profile?.painPoints ?? "", website: company.website ?? "" };
  const whatsappDrafts: Draft[] = found.map((l) => ({ l, e: l.phone ? toE164(l.phone) : null })).filter((x) => x.e && canHaveWhatsApp(x.e)).map(({ l, e }, i) => {
    if (guest && tierOf(i) !== "open") return { id: l.id, name: maskText(l.name), sub: "Unlock with an account", to: "", body: "", locked: true };
    return { id: l.id, name: l.name, sub: prettyPhone(e!), to: `${l.name} · ${prettyPhone(e!)}`, body: whatsappDraft(seller, { name: l.name, city: l.city }), href: "/app/whatsapp" };
  });
  const tab = q.tab === "companies" || q.tab === "people" || q.tab === "emails" || q.tab === "phones" ? q.tab : !running && emailDrafts.length ? "emails" : "companies";
  const tabHref = (t: string) => `/app/pipeline?tab=${t}#results`;

  return (
    <>
      <PageHeader title="Find leads" description="Everything runs on its own from your website or a short description. Drafts only: nothing is sent without your click." />
      <Flash {...q} />
      {!guest && balancePaise > 0 && <p role="status" className="mb-4 rounded-xl border border-ok/40 bg-ok/10 px-4 py-3 text-sm">Your credits are ready. Find and send to as many clients as your balance covers, every day, within safe sending limits.</p>}
      {!running && last?.status === "done" && wallet && (emailDrafts.length > 0 || whatsappDrafts.length > 0) && <DraftPopup runId={last.id} email={emailDrafts.find((d) => !d.locked)} whatsapp={whatsappDrafts.find((d) => !d.locked)} wallet={wallet} />}
      {running && <AutoRefresh ms={3000} />}
      <LiveTotals ws={ws} briefIds={briefIds} />

      <div className="grid gap-6 lg:grid-cols-[260px_1fr]">
        {/* Left: the six steps */}
        <nav aria-label="Steps" className="lg:sticky lg:top-4 lg:self-start">
          <Card className="p-3">
            <div className="px-2 pb-2 pt-1"><div className="truncate font-semibold">{company.name}</div><div className="truncate text-xs text-muted">{company.website ? company.website.replace(/^https?:\/\//, "") : "From your description"}</div></div>
            <ol className="space-y-0.5">
              {steps.map((s, i) => (
                <li key={s.key}><a href={`#step-${s.key}`} className={cn("flex items-center gap-3 rounded-lg px-2 py-2 text-sm transition hover:bg-raised", s.status === "running" && "bg-raised font-medium", s.status === "pending" && "text-muted")}>
                  <Icon s={s.status} className="h-4 w-4 shrink-0" /><span className="text-xs text-muted">{i + 1}</span><span className="truncate">{s.label}</span>
                </a></li>
              ))}
            </ol>
            <div className="border-t border-line px-2 pt-3 text-xs text-muted">{last ? (running ? "Running now…" : last.status === "done" ? "Finished" : "Stopped early") : "Starting…"}</div>
          </Card>
        </nav>

        {/* Right: one section per step */}
        <div className="flex min-w-0 flex-col gap-4">
          {steps.map((s, i) => (
            <Card key={s.key} id={`step-${s.key}`} className={cn("scroll-mt-4 p-5", s.status === "pending" && "opacity-60")}>
              <div className="flex flex-wrap items-center gap-2">
                <Icon s={s.status} /><span className="text-xs text-muted">Step {i + 1}</span>
                <h2 className="text-lg font-semibold">{s.label}</h2>
                {s.by && <Badge>{BY[s.by] ?? s.by}</Badge>}
              </div>

              {s.key === "read_site" && s.status !== "pending" && (
                <div className="mt-4 space-y-3">
                  {profile?.description && <p className="max-w-3xl text-sm">{profile.description}</p>}
                  <div className="flex flex-wrap gap-2 text-sm">
                    {place ? <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1"><MapPin className="h-3.5 w-3.5" />Location: {place}</span> : <span className="rounded-full border border-line px-3 py-1 text-muted">Location: not found</span>}
                    <span className="rounded-full border border-line px-3 py-1 text-muted" title="Tranco ranks the top 1 million sites. It is a popularity rank, not a visit count.">Traffic: {traffic ? (traffic.rank ? `rank #${traffic.rank.toLocaleString("en-US")}` : "not in the top 1M (small)") : "not available"}</span>
                  </div>
                  {keywords.length > 0 && <div><div className="text-xs font-medium uppercase tracking-wide text-muted">Keywords</div><div className="mt-2 flex flex-wrap gap-2">{keywords.map((k) => (<form key={k} action={removeKeyword} className="inline-flex items-center gap-1 rounded-full bg-accent/15 py-1 pl-2.5 pr-1 text-xs text-accent"><input type="hidden" name="keyword" value={k} />{k}<button type="submit" title={`Remove ${k}`} aria-label={`Remove keyword ${k}`} className="grid h-5 w-5 place-items-center rounded-full hover:bg-accent/25">×</button></form>))}</div><p className="mt-1 text-xs text-muted">Remove any keyword that does not fit. Searches use only the keywords that stay.</p></div>}
                  <a href="#adjust" className="inline-block text-sm text-accent hover:underline">Wrong company or country? Fix it →</a>
                </div>
              )}

              {s.key === "competitors" && s.status !== "pending" && searches.length > 0 && (
                <div className="mt-4"><div className="text-xs font-medium uppercase tracking-wide text-muted">How buyers search</div><Chips list={searches} /></div>
              )}


              {s.detail && <p className="mt-3 break-words text-sm text-muted">{s.detail}</p>}

              {s.key === "competitors" && competitors.length > 0 && (
                <div className="mt-4 space-y-4">
                  {(["city", "state", "country"] as const).map((scope) => {
                    const list = competitors.filter((c) => c.scope === scope);
                    if (!list.length) return null;
                    return (
                      <div key={scope}>
                        <div className="mb-2 text-xs font-medium uppercase tracking-wide text-muted">{scope === "city" ? "In your city" : scope === "state" ? "In your state" : "In your country"}: {list[0].place} · {list.length}</div>
                        <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
                          {list.map((c) => (
                            <li key={c.domain} className="min-w-0">
                              <a href={c.url} target="_blank" rel="noopener noreferrer" className="flex items-center gap-3 rounded-xl border border-line bg-raised/40 p-3 text-sm transition hover:border-accent/60 hover:bg-raised">
                                <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-sm font-semibold text-accent">{c.name.charAt(0).toUpperCase()}</span>
                                <span className="min-w-0"><span className="block truncate font-medium">{c.name}</span><span className="block truncate text-xs text-muted">{c.domain}</span></span>
                              </a>
                            </li>
                          ))}
                        </ul>
                      </div>
                    );
                  })}
                  <p className="text-xs text-muted">Found by searching your keywords on the web, nearest first. Check each one before relying on it.</p>
                </div>
              )}
              {s.key === "prospects" && (guest ? <LockedCountrySearch /> : (
                <form action={runPipeline} className="mt-4 flex flex-wrap items-end gap-2">
                  {/* The other settings of the last search are kept. */}
                  <input type="hidden" name="industry" value={last?.input.industry ?? ""} />
                  <input type="hidden" name="bookingUrl" value={profile?.bookingUrl || last?.input.bookingUrl || ""} />
                  <label className="text-sm"><span className="mb-1 block text-muted">Country (optional)</span>
                    <select name="country" defaultValue={COUNTRIES.includes(last?.input.location ?? "") ? last!.input.location : ""} className="h-10 w-64 max-w-full rounded-lg border border-line bg-raised px-3">
                      <option value="">Near me first (any country)</option>
                      {COUNTRIES.map((c) => <option key={c} value={c}>{c}</option>)}
                    </select>
                  </label>
                  <Submit disabled={running}>{running ? "Searching…" : "Find new customers"}</Submit>
                </form>
              ))}
              {s.key === "prospects" && running && s.status !== "pending" && (
                <div className="mt-4 rounded-xl border border-line bg-raised/40 p-3" role="status" aria-live="polite">
                  <div className="flex items-center gap-2 text-sm font-medium"><Loader2 className="h-4 w-4 animate-spin text-accent" />Collecting public data · {segs.reduce((n, x) => n + x.found, 0) || found.length} businesses so far</div>
                  <ul className="mt-2 space-y-1 text-xs text-muted">
                    {activityLines.map((line) => <li key={line} className="truncate">{line.replace(/^\d\d:\d\d:\d\d /, "")}</li>)}
                    {found.slice(-5).reverse().map((l, li) => <li key={l.id} className="truncate">Found {guest && tierOf(li) !== "open" ? maskText(l.name) : l.name}{l.city ? ` · ${l.city}` : ""}{l.website ? " · website" : ""}{l.phone ? " · phone" : ""}</li>)}
                  </ul>
                </div>
              )}
              {s.key === "campaign" && campaigns.length > 0 && <CampaignCards list={campaigns} />}
              {s.chips && s.chips.length > 0 && !["read_site"].includes(s.key) && !(s.key === "competitors" && competitors.length > 0) && <Chips list={s.chips} />}
              {s.items && s.items.length > 0 && !(s.key === "campaign" && campaigns.length > 0) && !(s.key === "competitors" && competitors.length > 0) &&<ul className="mt-2 space-y-1 text-sm text-muted">{s.items.map((it) => <li key={it} className="break-words">· {it}</li>)}</ul>}
              {s.status === "done" && LINK[s.key] && <a href={LINK[s.key]![0]} className="mt-3 inline-block text-sm text-accent hover:underline">{LINK[s.key]![1]} →</a>}
            </Card>
          ))}

          {!guest && !running && last?.status === "done" && found.length === 0 && (
            <Card className="order-first p-5">
              <h2 className="text-base font-semibold">No new customers left for these keywords</h2>
              <p className="mt-1 text-sm text-muted">Every business the sources returned is already in your list. Try a different keyword or kind of business. Earlier finds are under <Link className="text-accent underline" href="/app/leads">Leads</Link>.</p>
              <form action={runPipeline} className="mt-4 flex flex-wrap items-end gap-2">
                <input type="hidden" name="bookingUrl" value={profile?.bookingUrl || last.input.bookingUrl || ""} />
                <input type="hidden" name="location" value={last.input.location ?? ""} />
                <label className="text-sm"><span className="mb-1 block text-muted">New keyword or business type</span><input name="industry" required maxLength={80} placeholder="dental clinic" className="h-10 w-64 max-w-full rounded-lg border border-line bg-raised px-3" /></label>
                <Submit>Search again</Submit>
              </form>
            </Card>
          )}

          {/* Results: Companies, People, Emails */}
          {(found.length > 0 || people.length > 0 || drafts.length > 0) && ((): React.ReactNode => { const phones = whatsappDrafts; return (
            <Card id="results" className={cn("scroll-mt-4", !running && "order-first")}>
              <div className="flex flex-wrap gap-1 border-b border-line p-2">
                {([["companies", "Companies", Building2, found.length], ["people", "People", Users, people.length], ["emails", "Emails", Mail, drafts.length], ["phones", "WhatsApp", MessageCircle, phones.length]] as const).map(([k, label, I, n]) => (
                  <a key={k} href={tabHref(k)} className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm", tab === k ? "bg-raised font-medium" : "text-muted hover:bg-raised/60")}><I className="h-4 w-4" />{label}<span className="text-xs text-muted">{n}</span></a>
                ))}
              </div>
              {tab === "companies" && guest && <GuestFeed rows={found.map((l) => ({ id: l.id, name: l.name, website: l.website, city: l.city }))} running={running} />}
              {tab === "companies" && !guest && <ul className="divide-y divide-line">{found.map((l) => (
                <li key={l.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="truncate font-medium">{l.name}</div><div className="truncate text-xs text-muted">{[l.website?.replace(/^https?:\/\//, ""), l.city].filter(Boolean).join(" · ")}</div></div><span className="ml-auto flex items-center gap-2"><Badge>{l.status}</Badge>{(["good", "bad"] as const).map((v) => (<form key={v} action={rateLead}><input type="hidden" name="id" value={l.id} /><input type="hidden" name="verdict" value={v} /><button type="submit" title={v === "good" ? "Good lead" : "Bad lead: never save it again"} aria-label={v === "good" ? "Mark as good lead" : "Mark as bad lead"} className="rounded-md border border-line px-2 py-1 text-xs text-muted hover:bg-raised">{v === "good" ? "Good" : "Bad"}</button></form>))}</span></li>
              ))}</ul>}
              {tab === "phones" && <Outreach items={whatsappDrafts} channel="whatsapp" wallet={wallet} />}
              {tab === "people" && <ul className="divide-y divide-line">{people.map(({ c, l }, pi) => guest && tierOf(pi) !== "open" ? (
                <li key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="font-medium">{tierOf(pi) === "locked" ? "••••••••" : maskText(c.fullName)}</div><div className="truncate text-xs text-muted">{tierOf(pi) === "locked" ? "••••••••" : maskText(l.name)}</div></div></li>
              ) : (
                <li key={c.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="font-medium">{c.fullName}</div><div className="truncate text-xs text-muted">{c.title ? `${c.title}, ` : ""}{l.name}</div></div><span className="ml-auto"><EmailStatus s={c.emailStatus} /></span></li>
              ))}</ul>}
              {tab === "emails" && <Outreach items={emailDrafts} channel="email" wallet={wallet} />}
            </Card>
          ); })()}

          {segs.length > 0 && (
            <Card>
              <CardHeader title="Campaigns" description="One per audience." />
              <ul className="divide-y divide-line">
                {segs.map((x) => (
                  <li key={x.briefId} className="flex items-center justify-between gap-3 p-4 text-sm">
                    <div className="min-w-0"><div className="truncate font-medium">{x.name}</div><div className="text-xs text-muted">{x.found} found · {x.qualified} qualified{x.drafted ? ` · ${x.drafted} drafted` : ""}</div></div>
                    {x.campaignId && <a href={`/app/campaigns/${x.campaignId}`} className="shrink-0 text-accent hover:underline">Review</a>}
                  </li>
                ))}
              </ul>
            </Card>
          )}

          <Card id="adjust" className="scroll-mt-4">
            <details open={!last || last.status === "failed" || steps.some((s) => s.status === "skipped")}>
              <summary className="cursor-pointer list-none p-5 text-sm font-semibold">Wrong company or country? Adjust and re-run <span className="font-normal text-muted">(optional)</span></summary>
              <form action={runPipeline} className="space-y-4 border-t border-line p-5">
                <p className="text-xs text-muted">Everything is inferred automatically. Only fill these in to override it. Your profile edits are never overwritten.</p>
                <Field label="Company name"><Input name="companyName" defaultValue={company.name} /></Field>
                <Field label="Country or city where you sell" hint="Used when no address is found."><Input name="location" defaultValue={last?.input.location ?? ""} placeholder={place ?? "Austin, Texas"} /></Field>
                <Field label="Target a specific business type"><Input name="industry" defaultValue={last?.input.industry ?? ""} placeholder="dental clinic" /></Field>
                <div className="space-y-2"><Field label="Demo booking link"><Input name="bookingUrl" defaultValue={profile?.bookingUrl || last?.input.bookingUrl || ""} placeholder="cal.com/you/demo" /></Field><DemoLinkButton back="/app/pipeline" guest={Boolean(session.user.isGuest)} existing={false} /></div>
                <Submit className="w-full" disabled={running}>{running ? "Agents are running…" : "Run the agents again"}</Submit>
              </form>
            </details>
          </Card>
        </div>
      </div>
    </>
  );
}
