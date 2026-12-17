import { and, desc, eq, inArray, sql, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activity, audit } from "@/lib/core/log";
import { addContactToCampaign, gateForLead, generateCopyFor, ensureDraftCampaign } from "@/lib/campaigns/service";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { processLead } from "@/lib/pipeline/process";
import { saveAndSendDigest } from "./digest";
import { mapPool } from "@/lib/utils";
import { tierOf } from "@/lib/billing/access";
import { features } from "@/lib/core/env";
import { wikidataSupports } from "@/lib/discovery/wikidata";

/** Companies a signed-up user gets each day without paying. */
export const INCLUDED_DAILY = 100;

const actor = { type: "autopilot" as const };

/**
 * One Autopilot sweep for a company. Every step is audit-logged. It never starts a campaign:
 * campaigns begin only when a human clicks "Create and Start Campaign". With manual approval on
 * (default), it prepares draft leads with fresh copy; with it off, it can add leads to campaigns that a
 * human already started, still subject to the full send gate.
 */
export async function runAutopilot(companyId: string, opts: { force?: boolean } = {}) {
  const [company] = await db.select().from(schema.companies).where(eq(schema.companies.id, companyId));
  if (!company) return { skipped: "company not found" };
  const ws = company.workspaceId;
  const [s] = await db.select().from(schema.autopilotSettings).where(eq(schema.autopilotSettings.companyId, companyId));
  if (!company.systemEnabled) { await audit(ws, actor, "autopilot.skipped", { type: "company", id: companyId }, { reason: "master switch off" }); return { skipped: "master switch off" }; }
  if (!s?.enabled && !opts.force) return { skipped: "autopilot disabled" };
  const settings = s!;
  const summary = { discovered: 0, analyzed: 0, added: 0, regenerated: 0, blocked: 0 };
  await audit(ws, actor, "autopilot.started", { type: "company", id: companyId }, { limit: settings.dailyLeadLimit, minFit: settings.minFitScore, manual: settings.manualApproval });

  // Signed-up users get ${INCLUDED_DAILY} companies a day included; going past that needs prepaid balance.
  const tier = await tierOf(ws);
  const limit = Math.max(1, Math.min(settings.dailyLeadLimit, tier === "paid" ? 1000 : INCLUDED_DAILY));

  // 1) Discovery: every active audience is searched (nearest first), split over the free public sources, plus Google results for paid users.
  if (settings.discoveryEnabled) {
    try {
      const briefs = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.companyId, companyId), eq(schema.leadBriefs.archived, false), eq(schema.leadBriefs.executionMode, "QUEUE"), inArray(schema.leadBriefs.status, ["ready", "completed", "running", "draft", "failed"] as never[]))).limit(5);
      const targets = briefs.length ? briefs : [undefined];
      for (const brief of targets) {
        if (brief) await db.update(schema.leadBriefs).set({ dailyLeadTarget: Math.max(7, Math.ceil(limit / targets.length)) }).where(eq(schema.leadBriefs.id, brief.id));
        const providers = [...(features.googlePlaces() ? ["google_places"] : []), "osm", ...(brief && wikidataSupports(brief.targetIndustry) ? ["wikidata"] : []), ...(tier === "paid" && features.webSearch() ? ["serper"] : []), ...(tier === "paid" && features.geoapify() ? ["geoapify"] : [])] as ("osm" | "wikidata" | "serper" | "geoapify" | "google_places")[];
        for (const provider of providers) {
          const kind = brief ? "brief" : "exploration";
          const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: brief?.id, kind, provider: provider as never, actor });
          const r = await executeJob(job.id);
          summary.discovered += r?.added ?? 0;
          await audit(ws, actor, "autopilot.discovery", { type: "discovery_job", id: job.id }, { kind, provider, added: r?.added ?? 0 });
        }
      }
    } catch (e) {
      await audit(ws, actor, "autopilot.discovery_failed", { type: "company", id: companyId }, { error: (e as Error).message });
      await activity(ws, "autopilot.error", `Autopilot discovery failed: ${(e as Error).message}`, { companyId });
    }
  }

  // 2) Analyse any leads still waiting.
  const waiting = await db.select({ id: schema.discoveredCompanies.id }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.companyId, companyId), eq(schema.discoveredCompanies.status, "new"))).limit(limit);
  await mapPool(waiting, 4, async (w) => { await processLead(w.id); summary.analyzed++; }); // failures are recorded on the lead

  // 3) Pick qualified leads → target campaigns.
  const targets = settings.targetCampaignIds.length
    ? await db.select().from(schema.campaigns).where(and(inArray(schema.campaigns.id, settings.targetCampaignIds), eq(schema.campaigns.companyId, companyId), inArray(schema.campaigns.status, ["draft", "pending_approval", "approved", "active", "scheduled"])))
    : [await ensureDraftCampaign(ws, companyId, { name: "Autopilot drafts" })];
  const candidates = await db.select({ c: schema.contacts, l: schema.discoveredCompanies }).from(schema.contacts).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId))
    .where(and(eq(schema.discoveredCompanies.companyId, companyId), eq(schema.discoveredCompanies.status, "qualified"), eq(schema.contacts.emailStatus, "VERIFIED"), gte(schema.contacts.fitScore, settings.minFitScore), sql`not exists (select 1 from campaign_leads cl where cl.contact_id = ${schema.contacts.id})`))
    .orderBy(desc(schema.contacts.fitScore)).limit(limit);

  for (const { c } of candidates) {
    const camp = targets[summary.added % Math.max(1, targets.length)];
    if (!camp) break;
    try {
      const { cl } = await addContactToCampaign(ws, camp.id, c.id, "autopilot");
      await audit(ws, actor, "autopilot.lead_added", { type: "campaign_lead", id: cl.id }, { campaignId: camp.id, contact: c.fullName });
      summary.added++;
    } catch (e) {
      await audit(ws, actor, "autopilot.lead_skipped", { type: "contact", id: c.id }, { error: (e as Error).message });
    }
  }

  // 4) Fresh copy: regenerate against the latest bio/expertise right before the lead can be sent.
  if (settings.freshCopy) summary.regenerated = await refreshCopy(ws, companyId);

  // 5) With manual approval off, leads joining an already-active campaign are cleared only if the gate passes.
  if (!settings.manualApproval) {
    const pending = await db.select({ cl: schema.campaignLeads }).from(schema.campaignLeads).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId))
      .where(and(eq(schema.campaigns.companyId, companyId), eq(schema.campaigns.status, "active"), eq(schema.campaignLeads.status, "pending_approval"), eq(schema.campaignLeads.addedBy, "autopilot")));
    for (const { cl } of pending) {
      const g = await gateForLead(ws, cl.id, { campaign: "active", lead: "approved" });
      if (g.ok) await db.update(schema.campaignLeads).set({ status: "active", nextSendAt: new Date() }).where(eq(schema.campaignLeads.id, cl.id));
      else { summary.blocked++; await db.update(schema.campaignLeads).set({ status: "blocked", blockedReason: g.reasons.join("; ").slice(0, 400) }).where(eq(schema.campaignLeads.id, cl.id)); }
      await audit(ws, actor, g.ok ? "autopilot.lead_cleared" : "autopilot.lead_blocked", { type: "campaign_lead", id: cl.id }, { reasons: g.reasons });
    }
  }

  await db.update(schema.autopilotSettings).set({ lastRunAt: new Date() }).where(eq(schema.autopilotSettings.companyId, companyId));
  await audit(ws, actor, "autopilot.finished", { type: "company", id: companyId }, summary);
  await activity(ws, "autopilot.run", `Autopilot: ${summary.discovered} discovered, ${summary.added} lead(s) prepared`, { companyId, meta: summary });
  await saveAndSendDigest(ws, "company", companyId, settings.digestEmail || null, settings.timezone);
  return summary;
}

/** Regenerate sequences for not-yet-sent autopilot leads using the latest stored contact data. */
export async function refreshCopy(ws: string, companyId: string) {
  const rows = await db.select({ cl: schema.campaignLeads }).from(schema.campaignLeads).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId))
    .where(and(eq(schema.campaigns.companyId, companyId), inArray(schema.campaignLeads.status, ["draft", "pending_approval", "approved", "active"]), eq(schema.campaignLeads.currentStep, 0)));
  let n = 0;
  for (const { cl } of rows) {
    const [sentAny] = await db.select({ id: schema.emailMessages.id }).from(schema.emailMessages).where(and(eq(schema.emailMessages.campaignLeadId, cl.id), inArray(schema.emailMessages.status, ["sent", "simulated", "sending"]))).limit(1);
    if (sentAny) continue;
    const copy = await generateCopyFor(ws, cl.campaignId, cl.contactId);
    await db.delete(schema.emailSequences).where(eq(schema.emailSequences.campaignLeadId, cl.id));
    await db.insert(schema.emailSequences).values(copy.steps.map((x) => ({ workspaceId: ws, campaignLeadId: cl.id, step: x.step, subject: x.subject, body: x.body, delayDays: x.delayDays, generatedBy: copy.generatedBy, model: copy.model })));
    await audit(ws, actor, "autopilot.fresh_copy", { type: "campaign_lead", id: cl.id }, { by: copy.generatedBy });
    n++;
  }
  return n;
}
