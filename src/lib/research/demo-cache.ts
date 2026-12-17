import { and, desc, eq, gt, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { addContactToCampaign } from "@/lib/campaigns/service";
import { domainOf } from "@/lib/utils";

/** How long a successful demo scan of a website is served again instead of spending search credits. */
export const CACHE_DAYS = 7;
const MIN_COMPANIES = 10;

type Run = typeof schema.agentRuns.$inferSelect;
const plain = (r: Run) => r.input.auto === true && !r.input.location && !r.input.industry && !r.input.bookingUrl;
const newId = () => crypto.randomUUID();

/** A recent successful demo scan of the same website that no visitor has changed. Only demo scans are ever shared, never an account's. */
async function findSource(run: Run, domain: string) {
  const C = schema.companies;
  const rows = await db.select({ run: schema.agentRuns, company: C }).from(schema.agentRuns)
    .innerJoin(C, eq(C.id, schema.agentRuns.companyId))
    .innerJoin(schema.memberships, eq(schema.memberships.workspaceId, schema.agentRuns.workspaceId))
    .innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId))
    .where(and(eq(schema.users.isGuest, true), eq(schema.agentRuns.status, "done"), ne(schema.agentRuns.workspaceId, run.workspaceId), gt(schema.agentRuns.createdAt, new Date(Date.now() - CACHE_DAYS * 86_400_000))))
    .orderBy(desc(schema.agentRuns.createdAt)).limit(200);
  for (const r of rows) {
    const prospects = r.run.steps.find((s) => s.key === "prospects");
    if (!plain(r.run) || domainOf(r.company.website) !== domain || prospects?.status !== "done" || prospects.data?.reused) continue;
    const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, r.company.id));
    const end = r.run.updatedAt.getTime() + 1000;
    if (!profile || profile.updatedAt.getTime() > end || r.company.updatedAt.getTime() > end) continue;
    const [touched] = await db.select({ id: schema.auditLogs.id }).from(schema.auditLogs).where(and(eq(schema.auditLogs.workspaceId, r.run.workspaceId), eq(schema.auditLogs.actorType, "user"))).limit(1);
    if (touched) continue;
    const leads = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.companyId, r.company.id));
    if (leads.length < MIN_COMPANIES) continue;
    return { run: r.run, company: r.company, profile, leads };
  }
  return null;
}

/** Fills this demo run from an earlier scan of the same website. False when there is nothing suitable, and the real search runs. */
export async function reuseDemoScan(run: Run): Promise<boolean> {
  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, run.companyId));
  const domain = company?.website ? domainOf(company.website) : null;
  if (!domain || !plain(run)) return false;
  const src = await findSource(run, domain);
  if (!src) return false;
  const ws = run.workspaceId, companyId = run.companyId, now = new Date();
  const ids = new Map<string, string>();
  const remap = (old: string) => { const id = newId(); ids.set(old, id); return id; };
  const each = async <T,>(rows: T[], fn: (row: T) => Promise<unknown>) => { for (const r of rows) await fn(r); };

  const { id: _p, workspaceId: _w, companyId: _c, ...profile } = src.profile;
  await db.update(schema.companyProfiles).set({ ...profile, bookingUrl: "" }).where(eq(schema.companyProfiles.companyId, companyId));
  await db.update(schema.companies).set({ name: src.company.name }).where(eq(schema.companies.id, companyId));

  await each(await db.select().from(schema.leadBriefs).where(eq(schema.leadBriefs.companyId, src.company.id)),
    (b) => db.insert(schema.leadBriefs).values({ ...b, id: remap(b.id), workspaceId: ws, companyId }));
  await each(src.leads, (l) => db.insert(schema.discoveredCompanies).values({ ...l, id: remap(l.id), workspaceId: ws, companyId, briefId: l.briefId ? ids.get(l.briefId) ?? null : null, jobId: null, queryId: null, firstDiscoveredAt: now, lastSeenAt: now }));

  const leadIds = src.leads.map((l) => l.id);
  await each(await db.select().from(schema.buyingSignals).where(inArray(schema.buyingSignals.discoveredCompanyId, leadIds)),
    (s) => db.insert(schema.buyingSignals).values({ ...s, id: newId(), workspaceId: ws, discoveredCompanyId: ids.get(s.discoveredCompanyId)! }));
  const contacts = await db.select().from(schema.contacts).where(inArray(schema.contacts.discoveredCompanyId, leadIds));
  await each(contacts, (c) => db.insert(schema.contacts).values({ ...c, id: remap(c.id), workspaceId: ws, discoveredCompanyId: ids.get(c.discoveredCompanyId)! }));
  await each(await db.select().from(schema.enrichmentRecords).where(inArray(schema.enrichmentRecords.discoveredCompanyId, leadIds)),
    (e) => db.insert(schema.enrichmentRecords).values({ ...e, id: newId(), workspaceId: ws, discoveredCompanyId: ids.get(e.discoveredCompanyId!)!, contactId: e.contactId ? ids.get(e.contactId) ?? null : null }));

  // Drafts are written again for this visitor, never copied.
  const campaigns = await db.select().from(schema.campaigns).where(eq(schema.campaigns.companyId, src.company.id));
  for (const c of campaigns) {
    const id = remap(c.id);
    await db.insert(schema.campaigns).values({ id, workspaceId: ws, companyId, briefId: c.briefId ? ids.get(c.briefId) ?? null : null, name: c.name, tone: c.tone });
    const members = await db.select({ contactId: schema.campaignLeads.contactId }).from(schema.campaignLeads).where(eq(schema.campaignLeads.campaignId, c.id));
    for (const m of members) { const contactId = ids.get(m.contactId); if (contactId) await addContactToCampaign(ws, id, contactId, "user"); }
  }

  let json = JSON.stringify(src.run.steps);
  for (const [from, to] of ids) json = json.replaceAll(from, to);
  const steps = JSON.parse(json) as Run["steps"];
  const prospects = steps.find((s) => s.key === "prospects")!;
  const on = src.run.createdAt.toLocaleDateString("en-IN", { day: "numeric", month: "short" });
  prospects.detail = `${prospects.detail ?? ""} Reused from a scan of this website on ${on}, so no new searches were made.`.trim();
  prospects.data = { ...prospects.data, reused: true };
  await db.update(schema.agentRuns).set({ steps, status: "done" }).where(eq(schema.agentRuns.id, run.id));
  return true;
}
