import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import type { AgentStep } from "@/lib/db/schema";
import { aiEnabled } from "@/lib/ai/provider";
import { audit } from "@/lib/core/log";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { addContactToCampaign, ensureDraftCampaign } from "@/lib/campaigns/service";
import { mapPool } from "@/lib/utils";
import { wikidataSupports } from "@/lib/discovery/wikidata";
import { readSite } from "./site";
import { planStrategy, researchMarket } from "./strategy";

export { readSite } from "./site";
export { industriesIn, researchMarket, planStrategy } from "./strategy";

/** The seven steps shown to the user. They run automatically from a URL, with no questions asked. */
export const STEP_DEFS: Pick<AgentStep, "key" | "label">[] = [
  { key: "read_site", label: "Research your company" },
  { key: "competitors", label: "Explore competitors" },
  { key: "segments", label: "Define campaigns" },
  { key: "prospects", label: "Find potential customers" },
  { key: "people", label: "Find decision makers" },
  { key: "emails", label: "Write emails" },
  { key: "demos", label: "Book demos" },
];
export const freshSteps = (): AgentStep[] => STEP_DEFS.map((s) => ({ ...s, status: "pending", detail: "" }));

export type RunInput = { location: string; bookingUrl: string; industry?: string; auto?: boolean };
export async function startRun(ws: string, companyId: string, input: RunInput) {
  const [run] = await db.insert(schema.agentRuns).values({ workspaceId: ws, companyId, input, steps: freshSteps() }).returning();
  return run;
}

export type SegmentResult = { name: string; industry: string; briefId: string; found: number; qualified: number; campaignId?: string; drafted?: number };
const first = (s: string) => (s || "").trim();

export async function runAgentPipeline(runId: string) {
  const [run] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.id, runId));
  if (!run) return;
  const ws = run.workspaceId, companyId = run.companyId;
  const steps = freshSteps();
  const save = (status?: "running" | "done" | "failed") => db.update(schema.agentRuns).set({ steps, ...(status ? { status } : {}) }).where(eq(schema.agentRuns.id, runId));
  const set = async (i: number, p: Partial<AgentStep>) => { Object.assign(steps[i], p); await save(); };
  const skipFrom = async (from: number, why: string) => { for (let k = from; k < steps.length; k++) steps[k] = { ...steps[k], status: "skipped", detail: k === from ? why : "Waiting on an earlier step." }; await save("done"); };
  const actor = { type: "system" as const };

  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, companyId));
  if (!company || !profile) { await save("failed"); return; }
  const { bookingUrl, industry: wanted } = run.input;

  let i = 0;
  try {
    // 1 · research the company
    await set(0, { status: "running", detail: `Reading ${company.website}` });
    const site = await readSite(company.website);
    const r = await researchMarket(site);
    const location = run.input.location || profile.targetRegions[0] || site.location?.place || "";
    const fill: Record<string, unknown> = {};
    if (!first(profile.description) && r.description) fill.description = r.description;
    if (!first(profile.productsServices) && r.productsServices) fill.productsServices = r.productsServices;
    if (!first(profile.painPoints) && r.painPoints) fill.painPoints = r.painPoints;
    if (!first(profile.uniqueSellingPropositions) && r.usps) fill.uniqueSellingPropositions = r.usps;
    if (!first(profile.competitors) && r.competitors) fill.competitors = r.competitors;
    if (!profile.targetRegions.length && location) fill.targetRegions = [location];
    if (site.keywords.length) fill.keywords = site.keywords;
    if (bookingUrl) fill.bookingUrl = bookingUrl;
    if (Object.keys(fill).length) await db.update(schema.companyProfiles).set(fill).where(eq(schema.companyProfiles.companyId, companyId));
    if (site.ok && company.name === site.domain && site.name && site.name !== site.domain) await db.update(schema.companies).set({ name: site.name.slice(0, 60) }).where(eq(schema.companies.id, companyId));
    await set(0, {
      status: "done", by: site.ok ? (r.by === "ai" ? "ai" : "public-web") : undefined,
      detail: site.ok ? (r.description ? r.description.slice(0, 240) : `Read ${site.pages.length} page(s) on ${site.domain}. Not enough text to summarise.`) : (site.note ?? "Website could not be read."),
      chips: site.keywords,
      items: [
        site.ok && `Read ${site.pages.length} page(s): ${site.pages.map((p) => new URL(p).pathname || "/").join(", ")}`,
        location && `Location: ${location}${site.location && !run.input.location && !profile.targetRegions[0] ? ` (from ${site.location.basis})` : ""}`,
        site.emails.length > 0 && `Contact on site: ${[...site.emails, ...site.phones].join(", ")}`,
        site.socials.length > 0 && `Profiles: ${site.socials.map((s) => new URL(s).hostname.replace(/^www\./, "")).join(", ")}`,
      ].filter(Boolean) as string[],
    });

    // 2+3 · strategy (competitors, segments, ICP) comes from one analysis
    i = 1; await set(1, { status: "running", detail: "Mapping your market" });
    const strat = await planStrategy(site, r, location, wanted?.trim() ?? "");
    await set(1, strat.competitors.length
      ? { status: "done", by: strat.by === "ai" ? "ai" : "public-web", detail: strat.by === "ai" ? "Likely competitors. These are AI suggestions, so verify them." : "Competitors named on your own site.", chips: strat.competitors }
      : { status: "skipped", detail: aiEnabled() ? "No competitors could be identified." : "No competitors are named on your site. Add OPENAI_API_KEY for suggestions, or run an approved Exa search from Discovery." });

    i = 2; await set(2, { status: "running", detail: "Defining campaigns" });
    const segs = strat.segments.slice(0, 3);
    if (strat.segments.length) await db.update(schema.companyProfiles).set({
      targetIndustries: profile.targetIndustries.length ? profile.targetIndustries : strat.segments.map((s) => s.industry),
      ...(first(profile.idealCustomerProfile) ? {} : { idealCustomerProfile: strat.icp }),
    }).where(eq(schema.companyProfiles.companyId, companyId));
    if (!segs.length) {
      await set(2, { status: "done", detail: "Your site did not say clearly who you sell to, so no campaigns were defined. Type a target such as “dental clinic” under Adjust and re-run (or add an OpenAI key for automatic segmentation)." });
      await skipFrom(3, "No target segments.");
      return;
    }
    await set(2, {
      status: "done", by: strat.by === "ai" ? "ai" : "heuristic", detail: strat.icp || "Campaign segments defined.", chips: segs.map((s) => s.name),
      items: [...segs.map((s) => `${s.name}: ${s.rationale}`), strat.titles.length ? `Decision-makers to reach: ${strat.titles.join(", ")}` : "", strat.exclusions.length ? `Exclude: ${strat.exclusions.join(", ")}` : ""].filter(Boolean),
    });

    // 4 · find potential customers, one search per segment
    i = 3;
    if (!location) { await skipFrom(3, "Could not tell where you sell (no address on your site). Enter a place under Adjust and re-run."); return; }
    await set(3, { status: "running", detail: "Searching for businesses" });
    const results: SegmentResult[] = [];
    const provider = "osm" as const;
    for (const seg of segs) {
      const bname = `${seg.name} in ${location}`.slice(0, 60);
      const [existing] = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.companyId, companyId), eq(schema.leadBriefs.name, bname), eq(schema.leadBriefs.archived, false))).limit(1);
      const [brief] = existing ? [existing] : await db.insert(schema.leadBriefs).values({
        workspaceId: ws, companyId, name: bname, description: `Find ${seg.name.toLowerCase()} in ${location}. ${seg.rationale}`.slice(0, 400),
        targetLocation: location, targetIndustry: seg.industry, executionMode: "RUN_NOW", status: "queued",
      }).returning();
      // Two free public databases per segment: OpenStreetMap (every local business) and Wikidata (larger institutions).
      const sources: ("osm" | "wikidata")[] = ["osm", ...(wikidataSupports(seg.industry) ? ["wikidata" as const] : [])];
      const errs: string[] = [];
      let okSources = 0;
      for (const prov of sources) {
        try {
          const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: brief.id, kind: "brief", provider: prov, actor });
          await executeJob(job.id);
          okSources++;
        } catch (e) { errs.push(`${prov}: ${(e as Error).message.slice(0, 120)}`); }
      }
      if (!okSources) {
        await db.update(schema.leadBriefs).set({ status: "failed" }).where(eq(schema.leadBriefs.id, brief.id));
        results.push({ name: seg.name, industry: seg.industry, briefId: brief.id, found: 0, qualified: 0 });
        await set(3, { detail: `${seg.name}: ${errs.join("; ")}` });
        continue;
      }
      const [c] = await db.select({ total: sql<number>`count(*)`, q: sql<number>`coalesce(sum(case when ${schema.discoveredCompanies.status}='qualified' then 1 else 0 end),0)` }).from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.briefId, brief.id));
      results.push({ name: seg.name, industry: seg.industry, briefId: brief.id, found: Number(c.total), qualified: Number(c.q) });
      await set(3, { detail: `${results.length} of ${segs.length} segments searched`, data: { segments: results, provider } });
    }
    const totalFound = results.reduce((n, x) => n + x.found, 0);
    await set(3, {
      status: totalFound ? "done" : "skipped", by: "public-web", data: { segments: results, provider },
      detail: totalFound ? `Found ${totalFound} real organisation(s) in OpenStreetMap and Wikidata. Each website was read live for buying signals.` : "No businesses were found for these segments in this place. Try a larger city under Adjust.",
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
      await set(6, { status: "skipped", detail: "Waiting on emails." }); await save("done"); return;
    }
    const cta = bookingUrl ? `Worth a 15-minute demo? You can pick a time here: ${bookingUrl}` : null;
    let drafted = 0;
    for (const x of results) {
      if (!x.found) continue;
      const camp = await ensureDraftCampaign(ws, companyId, { name: x.name.slice(0, 60), briefId: x.briefId });
      if (cta) await db.update(schema.campaigns).set({ cta }).where(eq(schema.campaigns.id, camp.id));
      const cands = await db.select({ c: schema.contacts }).from(schema.contacts).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId))
        .where(and(eq(schema.discoveredCompanies.briefId, x.briefId), eq(schema.discoveredCompanies.status, "qualified"), eq(schema.contacts.emailStatus, "VERIFIED"))).orderBy(desc(schema.contacts.fitScore)).limit(5);
      let n = 0;
      await mapPool(cands, 3, async ({ c }) => { await addContactToCampaign(ws, camp.id, c.id, "user"); n++; });
      x.campaignId = camp.id; x.drafted = n; drafted += n;
    }
    await set(5, {
      status: drafted ? "done" : "skipped", by: drafted ? (aiEnabled() ? "ai" : "heuristic") : undefined, data: { segments: results },
      detail: drafted ? `${drafted} draft sequence(s) ready across ${results.filter((x) => x.drafted).length} campaign(s). Nothing is sent until you click "Create and Start Campaign".` : "No prospect has a VERIFIED email yet, so no emails were drafted. Check People and Email Verification.",
      items: drafted && !aiEnabled() ? ["No AI key set: these are plain templates built only from facts on file. Add OPENAI_API_KEY for fully personalised copy."] : [],
    });

    // 7 · demos
    i = 6; await set(6, { status: "running", detail: "Setting up demo booking" });
    await set(6, bookingUrl
      ? { status: "done", detail: "Your booking link is the call-to-action in every email. Replies marked interested get a suggested reply with the link, which you approve.", items: [bookingUrl] }
      : { status: "skipped", detail: "No booking link set. Add one (Calendly, Cal.com, any URL) under Adjust and re-run to put it in your emails." });

    await audit(ws, actor, "pipeline.completed", { type: "agent_run", id: runId }, { segments: results.length });
    await save("done");
  } catch (e) {
    await set(i, { status: "failed", detail: (e as Error).message.slice(0, 240) });
    for (let k = i + 1; k < steps.length; k++) steps[k] = { ...steps[k], status: "skipped", detail: "Skipped because an earlier step failed." };
    await save("failed");
  }
}
