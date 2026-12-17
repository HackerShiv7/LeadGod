import { reuseDemoScan } from "./demo-cache";
import { geoapifyCategories } from "@/lib/discovery/geoapify";
import { friendlyError } from "@/lib/core/friendly-error";
import { and, desc, eq, gt, inArray, lt, sql, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { AgentStep } from "@/lib/db/schema";
import { aiEnabled } from "@/lib/ai/provider";
import { audit } from "@/lib/core/log";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { addContactToCampaign, ensureDraftCampaign } from "@/lib/campaigns/service";
import { mapPool } from "@/lib/utils";
import { enqueue } from "@/lib/jobs/queue";
import { tierOf } from "@/lib/billing/access";
import { PREVIEW } from "@/lib/app/preview-gate";
import { wikidataSupports } from "@/lib/discovery/wikidata";
import { overtureSupports } from "@/lib/discovery/overture";
import { osmSupports } from "@/lib/discovery/queries";
import { env, features } from "@/lib/core/env";
import { recordUsage } from "@/lib/core/log";
import { exaCostCents } from "@/lib/discovery/exa";
import { findCompetitors } from "./competitors";
import { readSite, siteFromBrief } from "./site";
import { trafficFor } from "./traffic";
import { estimateSizes, planStrategy, researchMarket } from "./strategy";

export { readSite } from "./site";
export { industriesIn, researchMarket, planStrategy } from "./strategy";

/** The six steps shown to the user. They run automatically from a URL (or a short description), with no questions asked. */
export const STEP_DEFS: Pick<AgentStep, "key" | "label">[] = [
  { key: "read_site", label: "Research your company" },
  { key: "competitors", label: "Explore competitors" },
  { key: "campaign", label: "Define campaign" },
  { key: "prospects", label: "Find potential customers" },
  { key: "people", label: "Find decision makers" },
  { key: "emails", label: "Write emails" },
];
export const freshSteps = (): AgentStep[] => STEP_DEFS.map((s) => ({ ...s, status: "pending", detail: "" }));

export type RunInput = { location: string; bookingUrl: string; industry?: string; auto?: boolean };
export async function startRun(ws: string, companyId: string, input: RunInput) {
  const [run] = await db.insert(schema.agentRuns).values({ workspaceId: ws, companyId, input, steps: freshSteps() }).returning();
  return run;
}

export type SegmentResult = { name: string; industry: string; briefId: string; found: number; qualified: number; campaignId?: string; drafted?: number };
const first = (s: string) => (s || "").trim();
/** An audience can be searched now only when public business listings have a category for it. */
const isFindable = (industry: string) => osmSupports(industry) || wikidataSupports(industry) || overtureSupports(industry);

/**
 * A run lives inside one server process, so a restart (for example a deploy) leaves it "running" forever with later steps pending.
 * The worker calls this every minute: a run that has not changed for 6 minutes is claimed and started again from the top.
 * Searches and campaigns are reused by name and results are de-duplicated, so a second pass does not double anything.
 */
export async function resumeStaleRuns() {
  const stale = new Date(Date.now() - 6 * 60_000);
  const recent = new Date(Date.now() - 3 * 3600_000);
  const rows = await db.select({ id: schema.agentRuns.id }).from(schema.agentRuns)
    .where(and(eq(schema.agentRuns.status, "running"), lt(schema.agentRuns.updatedAt, stale), gt(schema.agentRuns.createdAt, recent))).limit(3);
  for (const { id } of rows) {
    // Claiming bumps updatedAt, so only one process picks a given run up.
    const [claimed] = await db.update(schema.agentRuns).set({ steps: freshSteps() }).where(and(eq(schema.agentRuns.id, id), eq(schema.agentRuns.status, "running"), lt(schema.agentRuns.updatedAt, stale))).returning({ id: schema.agentRuns.id });
    if (claimed) await runAgentPipeline(claimed.id).catch(() => {});
  }
  // Anything older than three hours that never finished is closed, so it stops showing as "running".
  await db.update(schema.agentRuns).set({ status: "failed" }).where(and(eq(schema.agentRuns.status, "running"), lt(schema.agentRuns.createdAt, recent)));
}

export async function runAgentPipeline(runId: string, attempt = 0): Promise<void> {
  const [run] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, runId));
  if (!run) return;
  const ws = run.workspaceId, companyId = run.companyId;
  const steps = freshSteps();
  const save = (status?: "running" | "done" | "failed") => db.update(schema.agentRuns).set({ steps, ...(status ? { status } : {}) }).where(eq(schema.agentRuns.id, runId));
  const set = async (i: number, p: Partial<AgentStep>) => { Object.assign(steps[i], p); await save(); };
  const skipFrom = async (from: number, why: string) => { for (let k = from; k < steps.length; k++) steps[k] = { ...steps[k], status: "skipped", detail: k === from ? why : "Waiting on an earlier step." }; await save("done"); };
  const actor = { type: "system" as const };
  // A guest preview searches only enough for 30 leads (5 per audience), and never spends web-search budget.
  const [who] = await db.select({ g: schema.users.isGuest }).from(schema.memberships).innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId)).where(eq(schema.memberships.workspaceId, ws)).limit(1);
  const isGuest = Boolean(who?.g);
  const tier = await tierOf(ws);

  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, companyId));
  if (!company || !profile) { await save("failed"); return; }
  // The same website scanned again as a demo is served from the earlier result. Any problem falls back to a real search.
  if (isGuest && attempt === 0 && (await reuseDemoScan(run).catch((e) => { console.error("[demo-cache]", (e as Error).message); return false; }))) return;
  const { bookingUrl, industry: wanted } = run.input;

  let i = 0;
  try {
    // 1 · research the company
    await set(0, { status: "running", detail: company.website ? `Reading ${company.website}` : "Reading your description" });
    const site = company.website ? await readSite(company.website) : siteFromBrief(company.name, profile.description || profile.productsServices);
    const [r, traffic] = await Promise.all([researchMarket(site), site.ok ? trafficFor(site.domain) : Promise.resolve(null)]);
    // No place typed and none on the site: search all of India rather than stopping.
    const placeGiven = run.input.location || profile.targetRegions[0] || site.location?.place || "";
    const location = placeGiven || "India";
    const fill: Record<string, unknown> = {};
    if (!first(profile.description) && r.description) fill.description = r.description;
    if (!first(profile.productsServices) && r.productsServices) fill.productsServices = r.productsServices;
    if (!first(profile.painPoints) && r.painPoints) fill.painPoints = r.painPoints;
    if (!first(profile.uniqueSellingPropositions) && r.usps) fill.uniqueSellingPropositions = r.usps;
    if (!first(profile.competitors) && r.competitors) fill.competitors = r.competitors;
    if (!profile.targetRegions.length && location) fill.targetRegions = [location];
    const keywords = r.keywords.length ? r.keywords : site.keywords;
    if (keywords.length) fill.keywords = keywords;
    if (bookingUrl) fill.bookingUrl = bookingUrl;
    if (Object.keys(fill).length) await db.update(schema.companyProfiles).set(fill).where(eq(schema.companyProfiles.companyId, companyId));
    if (site.ok && company.name === site.domain && site.name && site.name !== site.domain) await db.update(schema.companies).set({ name: site.name.slice(0, 60) }).where(eq(schema.companies.id, companyId));
    await set(0, {
      status: "done", by: site.ok ? (r.by === "ai" ? "ai" : "public-web") : undefined,
      detail: site.ok ? (r.description ? r.description.slice(0, 240) : `Read ${site.pages.length} page(s) on ${site.domain}. Not enough text to summarise.`) : (site.note ?? "Website could not be read."),
      chips: keywords, data: { traffic: traffic ?? null },
      items: [
        site.ok && site.pages.length > 0 && `Read ${site.pages.length} page(s): ${site.pages.map((p) => new URL(p).pathname || "/").join(", ")}`,
        traffic ? `Traffic: ${traffic.label}. A rank shows popularity, not visit counts.` : `Traffic: not available right now (the Tranco ranking could not be reached or there is no website). Nothing is guessed.`,
        location && `Location: ${location}${site.location && !run.input.location && !profile.targetRegions[0] ? ` (from ${site.location.basis})` : ""}`,
        site.emails.length > 0 && `Contact on site: ${[...site.emails, ...site.phones].join(", ")}`,
        site.socials.length > 0 && `Profiles: ${site.socials.map((s) => new URL(s).hostname.replace(/^www\./, "")).join(", ")}`,
      ].filter(Boolean) as string[],
    });

    // 2+3 · strategy (competitors, segments, ICP) comes from one analysis
    i = 1; await set(1, { status: "running", detail: "Mapping your market" });
    const strat = await planStrategy(site, r, location, wanted?.trim() ?? "");
    // Kinds the product analysis said would not buy are also handed to the accuracy check, so look-alikes are dropped from every audience.
    for (const sg of strat.segments) sg.avoid = [...new Set([...(sg.avoid ?? []), ...(r.nonBuyers ?? [])])].slice(0, 5);
    // Sites rarely name their rivals, so the keywords are searched on Google: your city first, then state, then country.
    if (features.webSearch() || features.exa()) {
      await set(1, { status: "running", detail: "Searching for competitors, nearest first" });
      // Keywords the user removed while the agents ran are dropped here: the profile holds the current list.
      const [live] = await db.select({ k: schema.companyProfiles.keywords }).from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, companyId));
      const kept = live ? keywords.filter((k) => live.k.includes(k)) : keywords;
      const cs = await findCompetitors({ keywords: kept.length ? kept : strat.searches, location, ownDomain: site.domain, sellerSummary: `${site.name}: ${r.productsServices || r.description}`.slice(0, 400) });
      if (cs.competitors.length) {
        if (cs.exaSearches) await recordUsage(ws, "exa", "competitor_search", exaCostCents(cs.exaSearches), cs.exaSearches, runId);
        if (!first(profile.competitors)) await db.update(schema.companyProfiles).set({ competitors: cs.competitors.map((c) => c.name).join(", ").slice(0, 600) }).where(eq(schema.companyProfiles.companyId, companyId));
        await set(1, {
          status: "done", by: "public-web",
          detail: `${cs.competitors.length} competitor(s) found ${cs.source === "exa" ? `with Exa web search (${cs.exaSearches} search(es), about ${cs.exaSearches} cent(s))${cs.note ? `, because ${cs.note.toLowerCase()}` : ""}` : "on Google"}${cs.competitors.length < 10 ? ". Fewer than 10, so try more keywords or a larger place under Adjust" : ""}. Nearest first.`,
          chips: cs.competitors.map((c) => c.name),
          items: [...cs.perPlace.map((p) => `${p.scope === "city" ? "City" : p.scope === "state" ? "State" : "Country"}: ${p.place}: ${p.found} new`), ...cs.competitors.map((c) => `${c.name} (${c.domain}), found in ${c.scope === "city" ? "your city" : c.scope === "state" ? "your state" : "your country"}`)],
          data: { searches: strat.searches, competitors: cs.competitors },
        });
      } else {
        await set(1, { status: "done", detail: cs.note ?? "Google returned no competitor sites for these keywords.", chips: strat.competitors, data: { searches: strat.searches } });
      }
    } else {
      await set(1, strat.competitors.length
        ? { status: "done", by: strat.by === "ai" ? "ai" : "public-web", detail: strat.by === "ai" ? "Likely competitors. These are AI suggestions, so verify them. Add SERPER_API_KEY (or a Google search key) to list real competitors from Google." : "Competitors named on your own site.", chips: strat.competitors, data: { searches: strat.searches } }
        : { status: "done", detail: "No competitors are named on your site. Add SERPER_API_KEY (or GOOGLE_CSE_API_KEY and GOOGLE_CSE_ID) so the keywords can be searched on Google for 10 to 20 real competitors, city first, then state, then country.", data: { searches: strat.searches } });
    }

    // 3 · define the campaigns: six audiences, each with its offer, pain, criteria and estimated size
    i = 2; await set(2, { status: "running", detail: "Defining six campaigns" });
    const segs = await estimateSizes(strat.segments.slice(0, 6), location);
    if (strat.segments.length) await db.update(schema.companyProfiles).set({
      // A target the user typed always wins over what was suggested.
      targetIndustries: wanted?.trim() ? [wanted.trim()] : profile.targetIndustries.length ? profile.targetIndustries : strat.segments.map((s) => s.industry),
      ...(first(profile.idealCustomerProfile) ? {} : { idealCustomerProfile: strat.icp }),
    }).where(eq(schema.companyProfiles.companyId, companyId));
    if (!segs.length) {
      await set(2, { status: "done", detail: "The description did not say clearly who you sell to, so no campaigns could be defined. Type a target such as “dental clinic” under Adjust and re-run, or check that an AI model is reachable." });
      await skipFrom(3, "No campaigns defined.");
      return;
    }
    const totalEst = segs.reduce((n, x) => n + (x.estCompanies ?? 0), 0);
    await set(2, {
      status: "done", by: strat.by === "ai" ? "ai" : "heuristic", detail: `${segs.length} campaign(s), one per audience. Nothing is sent until you start them.`,
      items: [`Who: ${strat.icp || segs.map((s) => s.name).join(", ")}`, strat.titles.length ? `Decision-makers to reach: ${strat.titles.join(", ")}` : "", strat.exclusions.length ? `Exclude: ${strat.exclusions.join(", ")}` : "", bookingUrl ? "Call to action: your booking link" : "Call to action: a short reply (add a booking link under Adjust)"].filter(Boolean),
      data: {
        // Sizes are the model's estimates (never database counts); share is each audience's part of the six.
        campaigns: segs.map((s) => ({
          name: s.name, industry: s.industry, titles: s.titles?.length ? s.titles : strat.titles, companySize: s.companySize ?? "", avoid: s.avoid ?? [], offer: s.offer ?? "", pain: s.pain ?? "", criteria: s.criteria ?? [], examples: s.examples ?? [],
          estCompanies: s.estCompanies ?? null, share: totalEst && s.estCompanies != null ? Math.round((s.estCompanies / totalEst) * 100) : null,
          findable: isFindable(s.industry), estimated: s.estCompanies != null,
        })),
      },
    });

    // 4 · find potential customers, one search per segment
    i = 3;
    // Nothing to base a search on: the site could not be read and no target was typed. Stop instead of searching template audiences.
    if (!site.ok && !wanted?.trim()) { await skipFrom(3, "Your website could not be read and no target was typed, so there is nothing to search for. Type a target such as “dental clinic” under Adjust and re-run."); return; }
    const searchable = segs.filter((x) => isFindable(x.industry)).slice(0, 6);
    if (!searchable.length && !features.exa()) { await skipFrom(3, "None of these audiences appear in public business listings (OpenStreetMap, Wikidata), so there is nothing to search yet. Run an approved Exa search from Discovery, or target a business type under Adjust."); return; }
    await set(3, { status: "running", detail: placeGiven ? "Searching for businesses" : "No place found on your site, so searching all of India" });
    const results: SegmentResult[] = [];
    const provider = "osm" as const;
    // All audiences are searched at the same time (they are different queries), instead of one after another.
    const ensureBrief = async (seg: (typeof segs)[number]) => {
      const bname = `${seg.name} in ${location}`.slice(0, 60);
      const [existing] = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.companyId, companyId), eq(schema.leadBriefs.name, bname), eq(schema.leadBriefs.archived, false))).limit(1);
      const [brief] = existing ? [existing] : await db.insert(schema.leadBriefs).values({
        workspaceId: ws, companyId, name: bname, description: `Find ${seg.name.toLowerCase()} in ${location}. ${seg.rationale}`.slice(0, 400),
        targetLocation: location, targetIndustry: seg.industry, companySize: (seg.companySize ?? "").slice(0, 40),
        leadRequirements: [...(seg.criteria ?? []).map((c) => `must: ${c}`), ...(seg.avoid ?? []).map((a) => `not a fit: ${a}`)].join("; ").slice(0, 500), executionMode: "RUN_NOW", status: "queued", dailyLeadTarget: isGuest ? 5 : 20,
      }).returning();
      return brief;
    };
    // An account's search counts, lists and drafts only businesses it has never been shown before.
    const fresh_ = isGuest ? undefined : gte(schema.discoveredCompanies.firstDiscoveredAt, run.createdAt);
    const countFor = async (briefId: string) => {
      const [c] = await db.select({ total: sql<number>`count(*)`, q: sql<number>`coalesce(sum(case when ${schema.discoveredCompanies.status}='qualified' then 1 else 0 end),0)` }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.briefId, briefId), fresh_));
      return { found: Number(c.total), qualified: Number(c.q) };
    };
    let done = 0;
    const upsert = (r: SegmentResult) => { const x = results.find((y) => y.briefId === r.briefId); if (x) Object.assign(x, r); else results.push(r); };
    let advanced = false;
    const setSearch = (p: Parameters<typeof set>[1]) => (advanced ? Promise.resolve() : set(3, p));
    const searchAll = mapPool(searchable, 6, async (seg) => {
      const brief = await ensureBrief(seg);
      upsert({ name: seg.name, industry: seg.industry, briefId: brief.id, found: 0, qualified: 0 });
      await setSearch({ data: { segments: results, provider } });
      // Two free public databases per segment: OpenStreetMap (every local business) and Wikidata (larger institutions).
      const sources: ("overture" | "osm" | "wikidata" | "serper" | "geoapify" | "google_places")[] = [...(features.geoapify() && geoapifyCategories(seg.industry).length ? ["geoapify" as const] : []), ...(features.webSearch() && tier === "paid" ? ["serper" as const] : []), ...(!isGuest && overtureSupports(seg.industry) ? ["overture" as const] : []), ...(osmSupports(seg.industry) ? ["osm" as const] : []), ...(wikidataSupports(seg.industry) ? ["wikidata" as const] : [])];
      const errs: string[] = [];
      let okSources = 0;
      const runSource = async (prov: (typeof sources)[number]) => {
        try {
          const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: brief.id, kind: "brief", provider: prov, actor });
          await executeJob(job.id);
          okSources++;
        } catch (e) { errs.push(`${prov}: ${(e as Error).message.slice(0, 120)}`); }
      };
      // Google Places is the main source. The others run when it gives too little (or its free allowance is used up); paid searches use all of them.
      if (features.googlePlaces()) await runSource("google_places");
      if (tier === "paid" || (await countFor(brief.id)).found < brief.dailyLeadTarget) await Promise.all(sources.map(runSource));
      // The free map servers are often down. If they gave this audience nothing, ask Google Maps (through Serper) rather than show an empty result.
      if (tier !== "paid" && features.webSearch() && !(await countFor(brief.id)).found) await runSource("serper");
      if (!okSources) {
        await db.update(schema.leadBriefs).set({ status: "failed" }).where(eq(schema.leadBriefs.id, brief.id));
        upsert({ name: seg.name, industry: seg.industry, briefId: brief.id, found: 0, qualified: 0 });
        await setSearch({ detail: `${seg.name}: ${errs.join("; ")}` });
        return;
      }
      const [c] = await db.select({ total: sql<number>`count(*)`, q: sql<number>`coalesce(sum(case when ${schema.discoveredCompanies.status}='qualified' then 1 else 0 end),0)` }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.briefId, brief.id), fresh_));
      upsert({ name: seg.name, industry: seg.industry, briefId: brief.id, found: Number(c.total), qualified: Number(c.q) });
      done++;
      await setSearch({ detail: `${done} of ${searchable.length} audiences searched`, data: { segments: results, provider } });
    }).catch((e) => console.error("[pipeline] search", (e as Error).message));
    if (isGuest) {
      // Demo: move on as soon as there are 10 checked companies with 10 emails. After a minute, 10 checked companies are enough; after
      // two and a half minutes it moves on with what it has. The remaining websites keep being read in the background.
      const started = Date.now();
      const enough = async () => {
        if (Date.now() - started > 150_000) return true;
        const ids = results.map((x) => x.briefId);
        if (!ids.length) return false;
        const DC = schema.discoveredCompanies;
        const [c] = await db.select({ n: sql<number>`count(*)` }).from(DC).where(and(inArray(DC.briefId, ids), sql`${DC.analyzedAt} is not null`));
        const [e] = await db.select({ n: sql<number>`count(*)` }).from(schema.contacts).innerJoin(DC, sql`${DC.id} = ${schema.contacts.discoveredCompanyId}`).where(and(inArray(DC.briefId, ids), sql`${schema.contacts.email} is not null`));
        return Number(c.n) >= PREVIEW.open && (Number(e.n) >= 10 || Date.now() - started > 60_000);
      };
      const ready = (async () => { for (let t = 0; t < 100; t++) { await new Promise((r) => setTimeout(r, 3000)); if (await enough()) return; } })();
      await Promise.race([searchAll, ready]);
      advanced = true;
      // The first pass ended but there are still fewer than 10 emails or phones: widen the free map search a little, a few times at most.
      for (let round = 0; round < 3 && results.reduce((n, x) => n + x.found, 0) < PREVIEW.open && !(await enough()); round++) {
        await Promise.race([searchAll.catch(() => {}), new Promise((r) => setTimeout(r, 1000))]);
        for (const x of results) {
          try {
            await db.update(schema.leadBriefs).set({ dailyLeadTarget: 12 + round * 3 }).where(eq(schema.leadBriefs.id, x.briefId));
            const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: x.briefId, kind: "brief", provider: "osm", actor });
            if (job.status === "pending") await executeJob(job.id);
          } catch { /* a busy map server must not stop the demo */ }
        }
      }
      for (const x of results) Object.assign(x, await countFor(x.briefId));
    } else await searchAll;
    results.sort((a, b) => searchable.findIndex((x) => x.industry === a.industry) - searchable.findIndex((x) => x.industry === b.industry));
    // Too few for the area? Widen with web search (Exa) across the country, the continent and then the world, within a daily spending cap.
    const WANT = 100;
    let webNote = "";
    if (tier === "paid" && results.reduce((n, x) => n + x.found, 0) < WANT && features.exa()) {
      const [spent] = await db.select({ c: sql<number>`coalesce(sum(${schema.providerUsage.costCents}),0)` }).from(schema.providerUsage).where(and(eq(schema.providerUsage.provider, "exa"), gt(schema.providerUsage.createdAt, new Date(Date.now() - 24 * 3600_000))));
      if (Number(spent.c) < env.EXA_DAILY_CAP_CENTS) {
        await set(3, { detail: "Fewer than 100 so far: widening with web search across your country, continent and the world" });
        let cents = 0;
        await mapPool(segs.slice(0, 3), 3, async (seg) => {
          try {
            const brief = await ensureBrief(seg);
            const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: brief.id, kind: "brief", provider: "exa", actor });
            // The person who started the search asked for it to go worldwide; the cost is capped per day and recorded as usage.
            await db.update(schema.discoveryJobs).set({ status: "pending", approvedAt: new Date() }).where(and(eq(schema.discoveryJobs.id, job.id), eq(schema.discoveryJobs.status, "awaiting_approval")));
            cents += job.estimatedCostCents;
            await executeJob(job.id);
            const n = await countFor(brief.id);
            const row = results.find((x) => x.briefId === brief.id);
            if (row) Object.assign(row, n); else results.push({ name: seg.name, industry: seg.industry, briefId: brief.id, ...n });
          } catch (e) { webNote = `Web search: ${(e as Error).message.slice(0, 100)}`; }
        });
        if (cents) webNote ||= `Web search added results (about ${(cents / 100).toFixed(2)} USD, within the daily cap).`;
      } else webNote = "Daily web-search budget reached, so results were not widened further today.";
    }
    const totalFound = results.reduce((n, x) => n + x.found, 0);
    await set(3, {
      status: totalFound ? "done" : "skipped", by: "public-web", data: { segments: results, provider },
      detail: totalFound ? `Found ${totalFound} real organisation(s) in public map and web listings (OpenStreetMap, Wikidata, Google results${isGuest ? "" : ", Overture Maps"})${webNote.startsWith("Web search added") ? " and the web" : ""}. Each website was read live for buying signals. ${webNote}`.trim() : isGuest ? "No businesses were found for these segments in this place. Try a larger city under Adjust." : "No new businesses could be found for these keywords. Change your keywords to search again.",
      items: results.map((x) => `${x.name}: ${x.found} found, ${x.qualified} qualified`),
    });

    // 5 · decision makers (found while analysing each site)
    i = 4; await set(4, { status: "running", detail: "Counting decision makers" });
    const [pc] = await db.select({ n: sql<number>`count(*)`, v: sql<number>`coalesce(sum(case when ${schema.contacts.emailStatus}='VERIFIED' then 1 else 0 end),0)` }).from(schema.contacts).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId)).where(eq(schema.discoveredCompanies.companyId, companyId));
    await set(4, {
      status: Number(pc.n) ? "done" : "skipped", by: "public-web",
      detail: Number(pc.n) ? `${pc.n} contact(s) found, ${pc.v} with a VERIFIED email. Only verified emails can be sent.` : "No named decision-makers were published on these companies' own websites.",
      items: ["Up to 2 people per company, each with its source page", "Emails: VERIFIED, RISKY, GUESS or INVALID (never guessed as verified)"],
    });

    // 6 · write emails (drafts only), one campaign per segment
    i = 5; await set(5, { status: "running", detail: "Writing a 3-step sequence per prospect" });
    const [fresh] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, companyId));
    if (!first(fresh.productsServices) && !first(fresh.description)) {
      await set(5, { status: "skipped", detail: "Your profile does not say what you sell, so emails would be generic. Fill in Products and services on the Company Profile page, then re-run." });
      await save("done"); return;
    }
    const cta = bookingUrl ? `Worth a 15-minute demo? You can pick a time here: ${bookingUrl}` : null;
    let drafted = 0;
    for (const x of results) {
      if (!x.found) continue;
      const camp = await ensureDraftCampaign(ws, companyId, { name: x.name.slice(0, 60), briefId: x.briefId });
      if (cta) await db.update(schema.campaigns).set({ cta }).where(eq(schema.campaigns.id, camp.id));
      const cands = await db.select({ c: schema.contacts }).from(schema.contacts).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId))
        .where(and(eq(schema.discoveredCompanies.briefId, x.briefId), fresh_, eq(schema.discoveredCompanies.status, "qualified"), inArray(schema.contacts.emailStatus, ["VERIFIED", "RISKY"]))).orderBy(sql`case when ${schema.contacts.emailStatus} = 'VERIFIED' then 0 else 1 end`, desc(schema.contacts.fitScore)).limit(5);
      let n = 0;
      await mapPool(cands, 3, async ({ c }) => { await addContactToCampaign(ws, camp.id, c.id, "user"); n++; });
      x.campaignId = camp.id; x.drafted = n; drafted += n;
    }
    await set(5, {
      status: drafted ? "done" : "skipped", by: drafted ? (aiEnabled() && !isGuest ? "ai" : "heuristic") : undefined, data: { segments: results },
      detail: drafted ? `${drafted} draft sequence(s) ready across ${results.filter((x) => x.drafted).length} campaign(s). Drafts for RISKY addresses cannot be sent unless the campaign opts in; INVALID ones are never drafted. Nothing is sent until you click "Create and Start Campaign".` : "No prospect has a VERIFIED or RISKY email yet, so no emails were drafted. Check People and Email Verification.",
      items: drafted && isGuest ? ["Demo drafts are plain templates built only from facts on file. A free account gets AI-written emails."] : drafted && !aiEnabled() ? ["No AI key set: these are plain templates built only from facts on file. Add OPENAI_API_KEY for fully personalised copy."] : [],
    });

    // Large background searches are for signed-up users with prepaid balance only. Demo visitors never use them.
    if (tier === "paid") await enqueue("guest.deepen", { companyId }, { workspaceId: ws, key: `deepen:${companyId}`, maxAttempts: 1 }).catch(() => {});
    await audit(ws, actor, "pipeline.completed", { type: "agent_run", id: runId }, { segments: results.length });
    await save("done");
  } catch (e) {
    console.error(`[pipeline] step ${i + 1} failed (attempt ${attempt + 1}):`, e);
    // A failure is usually a short-lived problem (a busy database, a slow model, a dropped connection). Everything the pipeline writes
    // is safe to repeat, so run it again twice, with a pause, before giving up. The page keeps showing "running" meanwhile.
    if (attempt < 2) {
      await set(i, { status: "running", detail: `${friendlyError(e)} Trying again automatically.` }).catch(() => {});
      await new Promise((r) => setTimeout(r, 8000 * (attempt + 1)));
      return runAgentPipeline(runId, attempt + 1);
    }
    await set(i, { status: "failed", detail: friendlyError(e) });
    for (let k = i + 1; k < steps.length; k++) steps[k] = { ...steps[k], status: "skipped", detail: "Skipped because an earlier step failed." };
    await save("failed");
  }
}
