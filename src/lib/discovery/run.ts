import { tierOf } from "@/lib/billing/access";
import { and, eq, inArray, sql } from "drizzle-orm";
import { overtureLadder } from "./overture";
import { learned } from "@/lib/learning/feedback";
import { serperLadder } from "./serper";
import { geoapifyLadder } from "./geoapify";
import { googlePlacesLadder } from "./google-places";
import { keepRelevant } from "./relevance";
import { db, schema } from "@/lib/db";
import { activity, audit, recordUsage } from "@/lib/core/log";
import { domainOf, mapPool, normalizeUrl } from "@/lib/utils";
import { planQueries } from "./queries";
import { searchOsm } from "./osm";
import { searchWikidata } from "./wikidata";
import { exaCostCents, searchExa } from "./exa";
import { demoCandidates } from "./demo";
import { placeLadder, originOf, distanceKm, type Rung } from "./geo";
import type { Candidate } from "./types";
import { features } from "@/lib/core/env";
import { processLead } from "@/lib/pipeline/process";
import type { PlannedQuery } from "./types";

export type Provider = PlannedQuery["provider"];
/** Map searches keep widening (city, state, country) until they have this many per audience. */
const PER_QUERY = 40;
/** Exa charges more past 25 results per search, so web searches stay at 25. */
const EXA_PER_QUERY = 25;

export const providerAvailable = (p: Provider) => (p === "exa" ? features.exa() : p === "overture" ? features.scraper() : p === "serper" ? features.webSearch() : p === "geoapify" ? features.geoapify() : p === "google_places" ? features.googlePlaces() : true);

/** Create a job and its planned queries. Paid providers wait for approval. */
export async function createDiscoveryJob(opts: {
  workspaceId: string; companyId: string; briefId?: string | null; kind: "brief" | "exploration" | "manual"; provider: Provider; actor: { type: "user" | "system" | "autopilot"; id?: string };
}) {
  const { workspaceId: ws, companyId } = opts;
  const [company] = await db.select().from(schema.companies).where(and(eq(schema.companies.id, companyId), eq(schema.companies.workspaceId, ws)));
  if (!company) throw new Error("Company not found");
  if (!company.systemEnabled) throw new Error("This company's master switch is off.");
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, companyId));
  const [brief] = opts.briefId ? await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.id, opts.briefId), eq(schema.leadBriefs.workspaceId, ws))) : [];
  if (opts.provider === "exa" && !features.exa()) throw new Error("EXA_API_KEY is not set. Add it in .env or choose OpenStreetMap.");

  const past = await db.select({ q: schema.searchQueries.query }).from(schema.searchQueries).where(and(eq(schema.searchQueries.companyId, companyId), eq(schema.searchQueries.provider, opts.provider)));
  const plans = await planQueries({ company, profile, brief: brief ?? null, provider: opts.provider, exploration: opts.kind === "exploration", avoid: opts.kind === "exploration" ? past.map((p) => p.q) : [] });
  if (!plans.length) throw new Error("No searches could be planned. Add target industries and a location to the company profile or brief.");

  const estimate = opts.provider === "exa" ? exaCostCents(plans.length) : 0;
  const [job] = await db.insert(schema.discoveryJobs).values({
    workspaceId: ws, companyId, briefId: brief?.id ?? null, kind: opts.kind, provider: opts.provider,
    status: estimate > 0 ? "awaiting_approval" : "pending", estimatedCostCents: estimate,
    log: [`Planned ${plans.length} search(es) via ${opts.provider}${estimate ? `, estimated cost ${(estimate / 100).toFixed(2)} USD` : " (free)"}`],
  }).returning();
  await db.insert(schema.searchQueries).values(plans.map((p) => ({ ...p, workspaceId: ws, companyId, jobId: job.id, briefId: brief?.id ?? null })));
  if (brief) await db.update(schema.leadBriefs).set({ status: estimate > 0 ? "awaiting_approval" : "queued" }).where(eq(schema.leadBriefs.id, brief.id));
  await audit(ws, opts.actor, "discovery.job_created", { type: "discovery_job", id: job.id }, { provider: opts.provider, estimateCents: estimate, kind: opts.kind });
  return job;
}

export async function approveJob(ws: string, jobId: string, userId: string) {
  const [job] = await db.update(schema.discoveryJobs).set({ status: "pending", approvedAt: new Date(), approvedBy: userId })
    .where(and(eq(schema.discoveryJobs.id, jobId), eq(schema.discoveryJobs.workspaceId, ws), eq(schema.discoveryJobs.status, "awaiting_approval"))).returning();
  if (job) await audit(ws, { type: "user", id: userId }, "discovery.job_approved", { type: "discovery_job", id: jobId }, { costCents: job.estimatedCostCents });
  return job ?? null;
}

/**
 * Start at the place asked for and widen city → state → whole country until enough businesses are found.
 * A failure on one step (for example a busy server on a big area) never throws away what was already found.
 */
export async function osmLadder(industry: string, location: string, limit: number, note: (s: string) => Promise<unknown>, known: ReadonlySet<string> = new Set()) {
  const extra = Math.min(known.size, 200); // ask for more than is already held, so there is something new left over
  let rungs: Rung[] = [];
  try { rungs = await placeLadder(location); } catch { /* fall back to the plain search below */ }
  if (!rungs.length) return (await searchOsm({ industry, location, limit: limit + extra })).filter((c) => !known.has(c.sourceRef)).slice(0, limit);
  const out: Candidate[] = [];
  const seen = new Set<string>(known);
  let lastErr: Error | null = null, ok = 0;

  if (limit >= 20) { // demo searches (small limits) stay on the quick nearest-first path
    // Full search: the city, the whole state and the whole country are searched at the same time, and the state and country are cut into
    // tiles that run side by side. Results are merged nearest first (city, then state, then country), so nearby businesses always come first.
    const grid = (b: [number, number, number, number], k: number) => {
      const [s, w, n, e] = b, out: [number, number, number, number][] = [];
      for (let i = 0; i < k; i++) for (let j = 0; j < k; j++) out.push([s + ((n - s) * i) / k, w + ((e - w) * j) / k, s + ((n - s) * (i + 1)) / k, w + ((e - w) * (j + 1)) / k]);
      return out;
    };
    const jobs: { r: Rung; tile?: [number, number, number, number]; label: string; around?: { lat: number; lon: number; radiusM: number } }[] = [];
    // Not city by city: the state the place belongs to and the whole country are searched. The city is inside the state, so nearby results still come first (sorted by distance below).
    const wide = rungs.filter((r) => r.scope === "state" || r.scope === "country");
    for (const r of wide.length ? wide : rungs) {
      const k = r.scope === "state" ? Number(process.env.OSM_STATE_TILES) || 2 : r.scope === "country" ? Number(process.env.OSM_COUNTRY_TILES) || 3 : 1;
      if (k > 1 && r.bbox && r.osm) grid(r.bbox, k).forEach((tile, i) => jobs.push({ r, tile, label: `${r.scope} "${r.label}" part ${i + 1}/${k * k}` }));
      else jobs.push({ r, label: `${r.scope} "${r.label}"` });
    }
    const perShard = Math.max(6, Math.ceil(limit / 2)) + extra;
    // One more quick query for the 30 km around the place, so the closest businesses are always in the answer.
    const near = await originOf(location).catch(() => null);
    if (near) jobs.unshift({ r: rungs[0], label: `nearby 30 km of "${location}"`, around: { lat: near.lat, lon: near.lon, radiusM: 30_000 } });
    const results = await Promise.allSettled(jobs.map((j) => searchOsm({ industry, location: j.r.scope === "city" ? location : j.r.label, limit: perShard, area: j.around ? undefined : j.r.osm, tile: j.tile, limitMs: 20_000, around: j.around })));
    const all: Candidate[] = [];
    for (let i = 0; i < jobs.length; i++) {
      const res = results[i];
      if (res.status === "fulfilled") { ok++; let n = 0; for (const c of res.value) if (!seen.has(c.sourceRef)) { seen.add(c.sourceRef); all.push(c); n++; } await note(`Searched ${jobs[i].label}: ${n} business(es)`); }
      else { lastErr = res.reason as Error; await note(`Searched ${jobs[i].label}: ${(res.reason as Error).message.slice(0, 120)}`); }
    }
    if (!ok && lastErr) throw lastErr;
    const origin = await originOf(location).catch(() => null);
    const dist = (c: Candidate) => (origin && c.lat != null && c.lon != null ? distanceKm(origin, c.lat, c.lon) : Infinity);
    return all.sort((a, b) => dist(a) - dist(b)).slice(0, limit);
  }

  // The quick search still visits every place in turn: the city fills the first share, then the state and the country add more.
  // Each step gets 25 s and the whole search 70 s, so a busy map server cannot hold it for minutes (a slow answer is still saved for next time).
  const stop = Date.now() + 70_000;
  let cap = 0;
  for (const r of rungs.filter((x) => x.scope !== "continent")) {
    if (Date.now() > stop) break;
    cap += r.scope === "city" ? limit : r.scope === "state" ? 4 : 3;
    const takeUpTo = (list: Candidate[]) => { let n = 0; for (const c of list) if (!seen.has(c.sourceRef) && out.length < cap) { seen.add(c.sourceRef); out.push(c); n++; } return n; };
    try {
      const list = await searchOsm({ industry, location: r.scope === "city" ? location : r.label, limit: cap - out.length + 5 + extra, area: r.osm, limitMs: 25_000 });
      ok++;
      await note(`Searched ${r.scope} "${r.label}": ${takeUpTo(list)} business(es)`);
    } catch (e) { lastErr = e as Error; await note(`Searched ${r.scope} "${r.label}": ${(e as Error).message.slice(0, 120)}`); }
  }
  if (!ok && lastErr) throw lastErr;
  return out;
}

/** No single source may hold a search for more than two minutes: a stuck one is stopped and the others carry on. */
const cap = <T,>(p: Promise<T>, ms = 120_000): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  return Promise.race([p, new Promise<T>((_, no) => { timer = setTimeout(() => no(new Error(`this source took longer than ${Math.round(ms / 1000)} s and was stopped`)), ms); })]).finally(() => clearTimeout(timer));
};

const push = async (jobId: string, line: string) =>
  db.update(schema.discoveryJobs).set({ log: sql`json_insert(${schema.discoveryJobs.log}, '$[#]', ${`${new Date().toISOString().slice(11, 19)} ${line}`})` }).where(eq(schema.discoveryJobs.id, jobId));

/** Execute a pending job: search → dedupe → store with provenance → analyse new leads. */
export async function executeJob(jobId: string, opts: { analyze?: boolean } = {}) {
  const [job] = await db.update(schema.discoveryJobs).set({ status: "running", startedAt: new Date() })
    .where(and(eq(schema.discoveryJobs.id, jobId), eq(schema.discoveryJobs.status, "pending"))).returning();
  if (!job) return null; // not pending: awaiting approval, already running or finished (idempotent)
  const ws = job.workspaceId;
  const queries = await db.select().from(schema.searchQueries).where(eq(schema.searchQueries.jobId, jobId));
  const [brief] = job.briefId ? await db.select().from(schema.leadBriefs).where(eq(schema.leadBriefs.id, job.briefId)) : [];
  if (brief) await db.update(schema.leadBriefs).set({ status: "running" }).where(eq(schema.leadBriefs.id, brief.id));

  // A guest preview needs only a handful per audience (the brief's daily target is small): search and save just that many.
  const small = Boolean(brief && brief.dailyLeadTarget <= 6);
  const perQuery = small && brief ? brief.dailyLeadTarget + 2 : PER_QUERY;
  let found = 0, added = 0, cost = 0;
  const newIds: string[] = [];
  const errors: string[] = [];
  try {
    for (const q of queries) {
      await db.update(schema.searchQueries).set({ status: "running" }).where(eq(schema.searchQueries.id, q.id));
      try {
        const industry = String(q.params.industry ?? q.query);
        const location = String(q.params.location ?? "");
        let isDemo = false;
        const origin = location ? await originOf(location).catch(() => null) : null;
        const lessons = await learned(ws, job.companyId);
        // Signed-up users are never given the same business twice: sources skip what is held and keep widening.
        const account = (await tierOf(ws)) !== "demo";
        const known = new Set(account ? (await db.select({ r: schema.discoveredCompanies.sourceRef }).from(schema.discoveredCompanies)
          .where(and(eq(schema.discoveredCompanies.companyId, job.companyId), eq(schema.discoveredCompanies.source, q.provider)))).map((x) => x.r) : []);
        let list;
        if (q.provider === "osm") list = await cap(osmLadder(industry, location, perQuery, (s) => push(jobId, s), known));
        else if (q.provider === "overture") list = await cap(overtureLadder(industry, location, perQuery, (s) => push(jobId, s), known));
        else if (q.provider === "serper") list = await cap(serperLadder(industry, location, perQuery, (s) => push(jobId, s), known));
        else if (q.provider === "google_places") list = await cap(googlePlacesLadder(ws, industry, location, Math.max(perQuery, 20), (s) => push(jobId, s), known));
        else if (q.provider === "geoapify") list = await cap(geoapifyLadder(industry, location, perQuery, (s) => push(jobId, s), known));
        else if (q.provider === "wikidata") list = await cap(searchWikidata({ industry, location, limit: perQuery + Math.min(known.size, 200) }));
        else if (q.provider === "exa") { list = await cap(searchExa(q.query, EXA_PER_QUERY)); cost += exaCostCents(1); await recordUsage(ws, "exa", "search", exaCostCents(1), 1, jobId); }
        else { list = demoCandidates(industry, location, PER_QUERY, jobId.slice(0, 6)); isDemo = true; }
        // Web results are only as good as the query, so each one is double-checked against the profession before it is saved.
        if ((q.provider === "exa" || q.provider === "overture" || q.provider === "serper") && industry) {
          const { kept, dropped } = await keepRelevant(industry, list, [brief?.leadRequirements, brief?.companySize ? `typical size ${brief.companySize}` : "", lessons.hint].filter(Boolean).join("; "));
          if (dropped.length) await push(jobId, `Removed ${dropped.length} result(s) that are not a ${industry}: ${dropped.slice(0, 3).map((d) => d.name).join(", ")}${dropped.length > 3 ? "..." : ""}`);
          list = kept;
        }
        // What this workspace taught the search: rejected companies are skipped; its good and bad examples guide the relevance check.
        if (lessons.badDomains.size) list = list.filter((c) => { const d = domainOf(c.website); return !d || !lessons.badDomains.has(d); });
        found += list.length;
        let newForQuery = 0;
        for (const c of list) {
          if (small && brief) { const [n] = await db.select({ n: sql<number>`count(*)` }).from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.briefId, brief.id)); if (Number(n.n) >= perQuery + (q.provider === "osm" ? 7 : 0)) break; }
          const domain = domainOf(c.website);
          const [dupe] = await db.select({ id: schema.discoveredCompanies.id, briefId: schema.discoveredCompanies.briefId, first: schema.discoveredCompanies.firstDiscoveredAt }).from(schema.discoveredCompanies)
            .where(and(eq(schema.discoveredCompanies.companyId, job.companyId), sql`((${schema.discoveredCompanies.source} = ${q.provider} AND ${schema.discoveredCompanies.sourceRef} = ${c.sourceRef}) OR (${domain} IS NOT NULL AND ${schema.discoveredCompanies.domain} = ${domain}) OR (${account ? 1 : 0} = 1 AND lower(${schema.discoveredCompanies.name}) = lower(${c.name})))`)).limit(1);
          if (dupe) {
            // A lead from an earlier run (new audiences, same company) moves to this brief, so a re-run shows its results; it is already analysed.
            const old = brief && dupe.briefId !== brief.id && dupe.first && Date.now() - dupe.first.getTime() > 15 * 60_000;
            await db.update(schema.discoveredCompanies).set({ lastSeenAt: new Date(), ...(old && brief ? { briefId: brief.id } : {}) }).where(eq(schema.discoveredCompanies.id, dupe.id));
            if (old) newForQuery++;
            continue;
          }
          const [row] = await db.insert(schema.discoveredCompanies).values({
            workspaceId: ws, companyId: job.companyId, briefId: job.briefId, name: c.name, domain, website: c.website ? normalizeUrl(c.website) : null,
            distanceKm: origin && c.lat != null && c.lon != null ? distanceKm(origin, c.lat, c.lon) : null, phone: c.phone, address: c.address, city: c.city, region: c.region, country: c.country, lat: c.lat, lon: c.lon, industry: c.industry, description: c.description,
            source: q.provider, sourceRef: c.sourceRef, sourceUrl: c.sourceUrl, isDemo, jobId, queryId: q.id, lastSeenAt: new Date(),
          }).onConflictDoNothing().returning({ id: schema.discoveredCompanies.id });
          if (row) {
            newIds.push(row.id); newForQuery++; added++;
            // Emails listed by the source are kept as unverified leads for the shared inbox; the site read may find better ones.
            for (const em of c.emails ?? []) await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: row.id, provider: q.provider, field: "directory_email", value: em, sourceUrl: c.sourceUrl ?? null, confidence: 0.5 });
          }
        }
        await db.update(schema.searchQueries).set({ status: "completed", resultsCount: list.length }).where(eq(schema.searchQueries.id, q.id));
        await push(jobId, `"${q.query}": ${list.length} result(s), ${newForQuery} new`);
      } catch (e) {
        errors.push(`${q.query}: ${(e as Error).message}`);
        await db.update(schema.searchQueries).set({ status: "failed" }).where(eq(schema.searchQueries.id, q.id));
        await push(jobId, `"${q.query}" failed: ${(e as Error).message}`);
      }
    }
    const allFailed = errors.length === queries.length;
    await db.update(schema.discoveryJobs).set({ status: allFailed ? "failed" : "completed", resultsCount: found, newCount: added, actualCostCents: cost, error: errors.join(" | ") || null, finishedAt: new Date() }).where(eq(schema.discoveryJobs.id, jobId));
    if (brief) await db.update(schema.leadBriefs).set({ status: allFailed ? "failed" : "completed", lastRunAt: new Date() }).where(eq(schema.leadBriefs.id, brief.id));
    await activity(ws, "discovery.completed", `Discovery ${allFailed ? "failed" : "finished"}: ${added} new lead(s) from ${found} result(s)`, { companyId: job.companyId, entityType: "discovery_job", entityId: jobId, meta: { found, added, provider: job.provider } });
  } catch (e) {
    await db.update(schema.discoveryJobs).set({ status: "failed", error: (e as Error).message, finishedAt: new Date() }).where(eq(schema.discoveryJobs.id, jobId));
    throw e;
  }

  if (opts.analyze !== false) {
    const cap = brief?.dailyLeadTarget ?? 10;
    // Different sites, so analysing a few at once is polite and several times faster than one by one.
    await mapPool(newIds.slice(0, cap), 6, (id) => processLead(id), (e) => { void push(jobId, `Analysis failed for a lead: ${(e as Error).message}`); });
    if (newIds.length) await push(jobId, `Analysed ${Math.min(cap, newIds.length)} lead(s)`);
  }
  return { found, added, newIds };
}

export const pendingJobsFor = (ws: string) => db.select().from(schema.discoveryJobs).where(and(eq(schema.discoveryJobs.workspaceId, ws), inArray(schema.discoveryJobs.status, ["pending", "running"])));
