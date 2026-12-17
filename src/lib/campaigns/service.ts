import { tierOf } from "@/lib/billing/access";
import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activity, audit } from "@/lib/core/log";
import { writeSequence } from "@/lib/copywriting/engine";
import { preSendGate } from "@/lib/sending/gate";

type Actor = { type: "user" | "system" | "autopilot"; id?: string };

export async function isSuppressed(ws: string, email: string) {
  const e = email.toLowerCase();
  const d = e.split("@")[1] ?? "";
  const [row] = await db.select({ id: schema.suppressionList.id }).from(schema.suppressionList)
    .where(and(eq(schema.suppressionList.workspaceId, ws), inArray(schema.suppressionList.value, [e, d]))).limit(1);
  return Boolean(row);
}

export async function suppress(ws: string, email: string, reason: "unsubscribe" | "bounce" | "manual" | "complaint" | "invalid", source: string, kind: "email" | "domain" = "email") {
  await db.insert(schema.suppressionList).values({ workspaceId: ws, value: email.toLowerCase(), kind, reason, source }).onConflictDoNothing();
  // Stop every active sequence for this address immediately.
  const contacts = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.workspaceId, ws), sql`lower(${schema.contacts.email}) = ${email.toLowerCase()}`));
  if (contacts.length) {
    await db.update(schema.campaignLeads).set({ status: reason === "unsubscribe" ? "unsubscribed" : reason === "bounce" ? "bounced" : "stopped", nextSendAt: null })
      .where(and(eq(schema.campaignLeads.workspaceId, ws), inArray(schema.campaignLeads.contactId, contacts.map((c) => c.id)), inArray(schema.campaignLeads.status, ["draft", "pending_approval", "approved", "active"])));
    await db.update(schema.emailMessages).set({ status: "cancelled", lastError: `Suppressed (${reason})` })
      .where(and(eq(schema.emailMessages.workspaceId, ws), eq(schema.emailMessages.toEmail, email.toLowerCase()), inArray(schema.emailMessages.status, ["queued", "sending"])));
  }
  await audit(ws, { type: "system" }, "suppression.added", null, { value: email, reason, source });
}

export async function ensureDraftCampaign(ws: string, companyId: string, opts: { name?: string; briefId?: string | null; emailAccountId?: string | null } = {}) {
  const [existing] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.workspaceId, ws), eq(schema.campaigns.companyId, companyId), eq(schema.campaigns.status, "draft"), opts.briefId ? eq(schema.campaigns.briefId, opts.briefId) : sql`1=1`)).limit(1);
  if (existing) return existing;
  const [acct] = opts.emailAccountId ? [{ id: opts.emailAccountId }] : await db.select({ id: schema.emailAccounts.id }).from(schema.emailAccounts).where(and(eq(schema.emailAccounts.workspaceId, ws), eq(schema.emailAccounts.status, "active"))).limit(1);
  const [c] = await db.insert(schema.campaigns).values({ workspaceId: ws, companyId, briefId: opts.briefId ?? null, name: opts.name ?? `Campaign ${new Date().toISOString().slice(0, 10)}`, emailAccountId: acct?.id ?? null }).returning();
  return c;
}

async function copyContext(ws: string, campaignId: string, contactId: string) {
  const [campaign] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, campaignId), eq(schema.campaigns.workspaceId, ws)));
  const [contact] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, contactId), eq(schema.contacts.workspaceId, ws)));
  if (!campaign || !contact) throw new Error("Campaign or contact not found");
  const [lead] = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.id, contact.discoveredCompanyId));
  const [seller] = await db.select().from(schema.companies).where(eq(schema.companies.id, campaign.companyId));
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, campaign.companyId));
  const [brief] = campaign.briefId ? await db.select().from(schema.leadBriefs).where(eq(schema.leadBriefs.id, campaign.briefId)) : [];
  const signals = await db.select().from(schema.buyingSignals).where(eq(schema.buyingSignals.discoveredCompanyId, lead.id));
  return { campaign, contact, lead, seller, profile, brief, signals };
}

export async function generateCopyFor(ws: string, campaignId: string, contactId: string) {
  const { campaign, contact, lead, seller, profile, brief, signals } = await copyContext(ws, campaignId, contactId);
  return writeSequence({ quick: (await tierOf(ws)) === "demo",
    seller: { name: seller.name, website: seller.website, description: profile.description, products: profile.productsServices, usps: profile.uniqueSellingPropositions, painPoints: profile.painPoints, senderName: profile.senderName },
    lead: { name: lead.name, website: lead.website, industry: lead.industry, city: lead.city },
    contact: { firstName: contact.firstName, title: contact.title, bio: contact.bio, expertise: contact.expertise },
    signals: signals.sort((a, b) => b.confidence - a.confidence).map((s) => ({ name: s.name, evidence: s.evidence })),
    brief: brief?.description, tone: campaign.tone, cta: campaign.cta, delays: campaign.followUpDelays, isDemo: contact.isDemo,
  });
}

/** Add a contact to a campaign as a draft lead with a generated sequence. */
export async function addContactToCampaign(ws: string, campaignId: string, contactId: string, by: "user" | "autopilot" = "user") {
  const [campaign] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, campaignId), eq(schema.campaigns.workspaceId, ws)));
  if (!campaign) throw new Error("Campaign not found");
  if (["completed", "failed"].includes(campaign.status)) throw new Error(`Campaign is ${campaign.status}`);
  const [existing] = await db.select().from(schema.campaignLeads).where(and(eq(schema.campaignLeads.campaignId, campaignId), eq(schema.campaignLeads.contactId, contactId)));
  if (existing) return { cl: existing, created: false };
  const copy = await generateCopyFor(ws, campaignId, contactId);
  const [cl] = await db.insert(schema.campaignLeads).values({ workspaceId: ws, campaignId, contactId, addedBy: by, status: campaign.status === "active" ? "pending_approval" : "draft" }).returning();
  await db.insert(schema.emailSequences).values(copy.steps.map((s) => ({ workspaceId: ws, campaignLeadId: cl.id, step: s.step, subject: s.subject, body: s.body, delayDays: s.delayDays, generatedBy: copy.generatedBy, model: copy.model })));
  return { cl, created: true };
}

export async function regenerateSequence(ws: string, campaignLeadId: string) {
  const [cl] = await db.select().from(schema.campaignLeads).where(and(eq(schema.campaignLeads.id, campaignLeadId), eq(schema.campaignLeads.workspaceId, ws)));
  if (!cl) throw new Error("Not found");
  const sent = await db.select({ id: schema.emailMessages.id }).from(schema.emailMessages).where(and(eq(schema.emailMessages.campaignLeadId, cl.id), inArray(schema.emailMessages.status, ["sent", "simulated"]))).limit(1);
  if (sent.length) throw new Error("This sequence has already started sending; it can't be regenerated.");
  const copy = await generateCopyFor(ws, cl.campaignId, cl.contactId);
  await db.delete(schema.emailSequences).where(eq(schema.emailSequences.campaignLeadId, cl.id));
  await db.insert(schema.emailSequences).values(copy.steps.map((s) => ({ workspaceId: ws, campaignLeadId: cl.id, step: s.step, subject: s.subject, body: s.body, delayDays: s.delayDays, generatedBy: copy.generatedBy, model: copy.model })));
  return copy;
}

/** Evaluate the send gate for one campaign lead at its current step. */
export async function gateForLead(ws: string, campaignLeadId: string, statusOverride?: { campaign?: string; lead?: string }) {
  const [row] = await db.select({ cl: schema.campaignLeads, campaign: schema.campaigns, contact: schema.contacts, company: schema.companies, profile: schema.companyProfiles, acct: schema.emailAccounts })
    .from(schema.campaignLeads)
    .innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId))
    .innerJoin(schema.contacts, eq(schema.contacts.id, schema.campaignLeads.contactId))
    .innerJoin(schema.companies, eq(schema.companies.id, schema.campaigns.companyId))
    .innerJoin(schema.companyProfiles, eq(schema.companyProfiles.companyId, schema.campaigns.companyId))
    .leftJoin(schema.emailAccounts, eq(schema.emailAccounts.id, schema.campaigns.emailAccountId))
    .where(and(eq(schema.campaignLeads.id, campaignLeadId), eq(schema.campaignLeads.workspaceId, ws)));
  if (!row) return { ok: false, reasons: ["Lead not found"], row: null };
  const [seq] = await db.select().from(schema.emailSequences).where(and(eq(schema.emailSequences.campaignLeadId, campaignLeadId), eq(schema.emailSequences.step, row.cl.currentStep)));
  const reasons: string[] = [];
  if (!row.acct) reasons.push("No sending mailbox selected for this campaign");
  else if (row.acct.status !== "active") reasons.push(`Mailbox is ${row.acct.status}`);
  if (!seq) reasons.push("No email written for this step");
  if (!row.contact.email) reasons.push("Contact has no email address");
  const gate = preSendGate({
    to: row.contact.email ?? "", emailStatus: row.contact.emailStatus, isDemoContact: row.contact.isDemo, mailboxProvider: row.acct?.provider ?? "smtp",
    suppressed: row.contact.email ? await isSuppressed(ws, row.contact.email) : false, campaignAllowsRisky: row.campaign.allowRisky,
    subject: seq?.subject ?? "", body: seq?.body ?? "", postalAddress: row.profile.postalAddress,
    campaignStatus: statusOverride?.campaign ?? row.campaign.status, leadStatus: statusOverride?.lead ?? row.cl.status, companyEnabled: row.company.systemEnabled,
  });
  const all = [...reasons, ...gate.reasons];
  return { ok: all.length === 0, reasons: all, row, seq };
}

export async function submitForApproval(ws: string, campaignId: string, actor: Actor) {
  const [c] = await db.update(schema.campaigns).set({ status: "pending_approval" }).where(and(eq(schema.campaigns.id, campaignId), eq(schema.campaigns.workspaceId, ws), eq(schema.campaigns.status, "draft"))).returning();
  if (c) {
    await db.update(schema.campaignLeads).set({ status: "pending_approval" }).where(and(eq(schema.campaignLeads.campaignId, campaignId), eq(schema.campaignLeads.status, "draft")));
    await audit(ws, actor, "campaign.submitted", { type: "campaign", id: campaignId });
  }
  return c ?? null;
}

/**
 * "Create and Start Campaign": the only way a campaign becomes active. Requires a
 * user actor. Leads that fail the gate are blocked with a reason; if none pass, nothing starts.
 */
export async function startCampaign(ws: string, campaignId: string, userId: string) {
  // Defence in depth: whatever the caller, a guest workspace can never start sending.
  const [owner] = await db.select({ guest: schema.users.isGuest }).from(schema.users).where(eq(schema.users.id, userId));
  if (owner?.guest) throw new Error("Create an account to send email.");
  const [campaign] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, campaignId), eq(schema.campaigns.workspaceId, ws)));
  if (!campaign) throw new Error("Campaign not found");
  if (!["draft", "pending_approval", "approved", "paused"].includes(campaign.status)) throw new Error(`A ${campaign.status} campaign can't be started`);
  const leads = await db.select().from(schema.campaignLeads).where(and(eq(schema.campaignLeads.campaignId, campaignId), inArray(schema.campaignLeads.status, ["draft", "pending_approval", "approved", "active", "blocked"])));
  if (!leads.length) throw new Error("Add at least one lead before starting.");
  let ok = 0;
  const blocked: { id: string; reasons: string[] }[] = [];
  for (const l of leads) {
    const g = await gateForLead(ws, l.id, { campaign: "approved", lead: "approved" });
    if (g.ok) {
      ok++;
      await db.update(schema.campaignLeads).set({ status: "active", nextSendAt: l.nextSendAt ?? new Date(), blockedReason: null }).where(eq(schema.campaignLeads.id, l.id));
    } else {
      blocked.push({ id: l.id, reasons: g.reasons });
      await db.update(schema.campaignLeads).set({ status: "blocked", blockedReason: g.reasons.join("; ").slice(0, 500), nextSendAt: null }).where(eq(schema.campaignLeads.id, l.id));
    }
  }
  if (!ok) throw new Error(`No lead is ready to send. ${blocked[0]?.reasons.join("; ") ?? ""}`);
  await db.update(schema.campaigns).set({ status: "active", approvedAt: new Date(), approvedBy: userId, startedAt: campaign.startedAt ?? new Date(), pausedAt: null }).where(eq(schema.campaigns.id, campaignId));
  await audit(ws, { type: "user", id: userId }, "campaign.started", { type: "campaign", id: campaignId }, { leadsActive: ok, leadsBlocked: blocked.length });
  await activity(ws, "campaign.started", `Campaign "${campaign.name}" started with ${ok} lead(s)`, { companyId: campaign.companyId, entityType: "campaign", entityId: campaignId });
  return { started: ok, blocked };
}

export async function setCampaignPaused(ws: string, campaignId: string, paused: boolean, userId: string) {
  const [c] = await db.update(schema.campaigns).set(paused ? { status: "paused", pausedAt: new Date() } : { status: "active", pausedAt: null })
    .where(and(eq(schema.campaigns.id, campaignId), eq(schema.campaigns.workspaceId, ws), eq(schema.campaigns.status, paused ? "active" : "paused"))).returning();
  if (c) {
    if (paused) await db.update(schema.emailMessages).set({ status: "cancelled", lastError: "Campaign paused" }).where(and(eq(schema.emailMessages.workspaceId, ws), eq(schema.emailMessages.status, "queued"), inArray(schema.emailMessages.campaignLeadId, db.select({ id: schema.campaignLeads.id }).from(schema.campaignLeads).where(eq(schema.campaignLeads.campaignId, campaignId)))));
    await audit(ws, { type: "user", id: userId }, paused ? "campaign.paused" : "campaign.resumed", { type: "campaign", id: campaignId });
  }
  return c ?? null;
}
