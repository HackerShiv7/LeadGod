import { and, eq, gte, inArray, lte, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, schema } from "@/lib/db";
import { activity } from "@/lib/core/log";
import { gateForLead, suppress } from "@/lib/campaigns/service";
import { sendViaAccount, PermanentSendError } from "./providers";
import { unsubUrl, withFooter } from "./gate";
import { inSendWindow } from "./window";
import { billingOn, credit, debit, priceOf } from "@/lib/billing/wallet";

const startOfLocalDay = (tz: string, now = new Date()) => {
  const d = new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(now);
  // Approximate local midnight by walking back to the first instant whose local date matches.
  let t = new Date(`${d}T00:00:00Z`).getTime();
  const off = new Date(now.toLocaleString("en-US", { timeZone: tz })).getTime() - new Date(now.toLocaleString("en-US", { timeZone: "UTC" })).getTime();
  t -= off;
  return new Date(t);
};

/** Turn due campaign leads into queued messages (re-checking the gate each time). */
export async function scheduleDue(now = new Date()) {
  const due = await db.select().from(schema.campaignLeads).where(and(eq(schema.campaignLeads.status, "active"), lte(schema.campaignLeads.nextSendAt, now)));
  let queued = 0;
  for (const cl of due) {
    const [camp] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, cl.campaignId));
    if (camp?.status !== "active") continue;
    const g = await gateForLead(cl.workspaceId, cl.id);
    if (!g.ok || !g.row || !g.seq) {
      await db.update(schema.campaignLeads).set({ status: "blocked", blockedReason: g.reasons.join("; ").slice(0, 500), nextSendAt: null }).where(eq(schema.campaignLeads.id, cl.id));
      await activity(cl.workspaceId, "send.blocked", `Blocked before sending: ${g.reasons[0]}`, { companyId: camp.companyId, entityType: "campaign_lead", entityId: cl.id });
      continue;
    }
    const to = g.row.contact.email!.toLowerCase();
    const domain = g.row.acct!.email.split("@")[1];
    const [prev] = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.campaignLeadId, cl.id), inArray(schema.emailMessages.status, ["sent", "simulated"]))).orderBy(sql`${schema.emailMessages.step} asc`).limit(1);
    const inserted = await db.insert(schema.emailMessages).values({
      workspaceId: cl.workspaceId, campaignLeadId: cl.id, emailAccountId: g.row.acct!.id, contactId: g.row.contact.id, conversationId: prev?.conversationId ?? null,
      kind: "sequence", step: cl.currentStep, toEmail: to, fromEmail: g.row.acct!.email, subject: g.seq.subject, body: g.seq.body, status: "queued", scheduledFor: now,
      messageIdHeader: `<${randomUUID()}@${domain}>`, inReplyTo: prev?.messageIdHeader ?? null, threadId: prev?.threadId ?? null, idempotencyKey: `seq:${cl.id}:${cl.currentStep}`,
    }).onConflictDoNothing().returning({ id: schema.emailMessages.id });
    if (inserted.length) queued++;
    // Prevent re-queueing while this message is outstanding.
    await db.update(schema.campaignLeads).set({ nextSendAt: null }).where(eq(schema.campaignLeads.id, cl.id));
  }
  return queued;
}

const BACKOFF_MIN = [5, 30, 120];

/** Send due queued messages within limits and office hours. Safe to run every minute from multiple workers. */
export async function sendTick(now = new Date()) {
  await scheduleDue(now);
  const queued = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.status, "queued"), lte(schema.emailMessages.scheduledFor, now))).orderBy(sql`${schema.emailMessages.scheduledFor} asc`).limit(100);
  const result = { sent: 0, simulated: 0, deferred: 0, failed: 0, blocked: 0 };
  for (const m of queued) {
    const [acct] = m.emailAccountId ? await db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.id, m.emailAccountId)) : [];
    if (!acct || acct.status !== "active") { result.deferred++; continue; }
    // dry-run mailboxes ignore office hours so rehearsals are instant
    if (acct.provider !== "dryrun" && !inSendWindow(now, { timezone: acct.timezone, start: acct.officeHoursStart, end: acct.officeHoursEnd, days: acct.sendDays })) { result.deferred++; continue; }

    const dayStart = startOfLocalDay(acct.timezone, now);
    const [{ day }] = await db.select({ day: sql<number>`count(*)` }).from(schema.emailMessages).where(and(eq(schema.emailMessages.emailAccountId, acct.id), inArray(schema.emailMessages.status, ["sent", "simulated"]), gte(schema.emailMessages.sentAt, dayStart)));
    const [{ hour }] = await db.select({ hour: sql<number>`count(*)` }).from(schema.emailMessages).where(and(eq(schema.emailMessages.emailAccountId, acct.id), inArray(schema.emailMessages.status, ["sent", "simulated"]), gte(schema.emailMessages.sentAt, new Date(now.getTime() - 3600_000))));
    if (day >= acct.dailyLimit || hour >= acct.hourlyLimit) { result.deferred++; continue; }
    if (m.campaignLeadId) {
      const [cl] = await db.select().from(schema.campaignLeads).where(eq(schema.campaignLeads.id, m.campaignLeadId));
      const [camp] = cl ? await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, cl.campaignId)) : [];
      if (camp) {
        const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(schema.emailMessages).where(and(inArray(schema.emailMessages.status, ["sent", "simulated"]), gte(schema.emailMessages.sentAt, dayStart), inArray(schema.emailMessages.campaignLeadId, db.select({ id: schema.campaignLeads.id }).from(schema.campaignLeads).where(eq(schema.campaignLeads.campaignId, camp.id)))));
        if (n >= camp.dailyLimit) { result.deferred++; continue; }
      }
    }

    // Claim atomically; another worker may have it.
    const claimed = await db.update(schema.emailMessages).set({ status: "sending", attempts: sql`${schema.emailMessages.attempts} + 1` }).where(and(eq(schema.emailMessages.id, m.id), eq(schema.emailMessages.status, "queued"))).returning();
    if (!claimed.length) continue;

    // Final gate immediately before sending (suppression may have changed since queueing).
    if (m.kind === "sequence" && m.campaignLeadId) {
      const g = await gateForLead(m.workspaceId, m.campaignLeadId);
      if (!g.ok) {
        await db.update(schema.emailMessages).set({ status: "blocked", lastError: g.reasons.join("; ").slice(0, 500) }).where(eq(schema.emailMessages.id, m.id));
        await db.update(schema.campaignLeads).set({ status: "blocked", blockedReason: g.reasons.join("; ").slice(0, 500), nextSendAt: null }).where(eq(schema.campaignLeads.id, m.campaignLeadId));
        result.blocked++;
        continue;
      }
    }
    const [profile] = await db.select({ postal: schema.companyProfiles.postalAddress, name: schema.companies.name, sender: schema.companyProfiles.senderName })
      .from(schema.campaignLeads).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId)).innerJoin(schema.companies, eq(schema.companies.id, schema.campaigns.companyId)).innerJoin(schema.companyProfiles, eq(schema.companyProfiles.companyId, schema.campaigns.companyId))
      .where(eq(schema.campaignLeads.id, m.campaignLeadId ?? ""));
    // Prepaid billing: charge just before sending (rehearsal mailboxes are free). Too little balance holds the message instead of dropping it.
    const fee = billingOn() && acct.provider !== "dryrun" ? priceOf("email") : 0;
    const chargeRef = `email:${m.id}:${claimed[0].attempts}`;
    if (fee && !(await debit(m.workspaceId, fee, chargeRef, "Email sent"))) {
      await db.update(schema.emailMessages).set({ status: "queued", lastError: "Waiting for balance: add money to send.", scheduledFor: new Date(now.getTime() + 30 * 60_000) }).where(eq(schema.emailMessages.id, m.id));
      result.deferred++;
      continue;
    }
    const url = unsubUrl(m.workspaceId, m.toEmail);
    const text = profile ? withFooter(m.body, { postalAddress: profile.postal, unsubscribeUrl: url, senderCompany: profile.name }) : m.body;
    try {
      const out = await sendViaAccount(acct, { from: acct.email, fromName: acct.displayName || profile?.sender || acct.email, to: m.toEmail, subject: m.subject, text, messageId: m.messageIdHeader ?? `<${randomUUID()}@localhost>`, inReplyTo: m.inReplyTo, unsubscribeUrl: url });
      await finalizeSent(m, out.simulated, out.providerMessageId, now);
      if (out.simulated) result.simulated++; else result.sent++;
    } catch (e) {
      if (fee) await credit(m.workspaceId, fee, "refund", `refund:${chargeRef}`, "Email failed, refunded");
      const perm = e instanceof PermanentSendError;
      const attempts = claimed[0].attempts;
      const retry = !perm && attempts < BACKOFF_MIN.length + 1;
      await db.update(schema.emailMessages).set({ status: retry ? "queued" : "failed", lastError: (e as Error).message.slice(0, 500), scheduledFor: retry ? new Date(now.getTime() + BACKOFF_MIN[attempts - 1] * 60_000) : m.scheduledFor }).where(eq(schema.emailMessages.id, m.id));
      if (!retry && m.campaignLeadId) await db.update(schema.campaignLeads).set({ status: "stopped", blockedReason: `Send failed: ${(e as Error).message}`.slice(0, 300) }).where(eq(schema.campaignLeads.id, m.campaignLeadId));
      if (perm && /5\d\d|invalid|no such user|mailbox/i.test((e as Error).message)) await suppress(m.workspaceId, m.toEmail, "bounce", "send-error");
      result.failed++;
    }
  }
  return result;
}

async function finalizeSent(m: typeof schema.emailMessages.$inferSelect, simulated: boolean, providerId: string | null, now: Date) {
  let conversationId = m.conversationId;
  if (!conversationId && m.campaignLeadId) {
    const [cl] = await db.select().from(schema.campaignLeads).where(eq(schema.campaignLeads.id, m.campaignLeadId));
    const [camp] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, cl.campaignId));
    const [conv] = await db.insert(schema.conversations).values({ workspaceId: m.workspaceId, companyId: camp.companyId, contactId: m.contactId, emailAccountId: m.emailAccountId, campaignLeadId: m.campaignLeadId, subject: m.subject, counterpartEmail: m.toEmail, lastMessageAt: now }).returning();
    conversationId = conv.id;
  }
  await db.update(schema.emailMessages).set({ status: simulated ? "simulated" : "sent", sentAt: now, providerMessageId: providerId, conversationId, threadId: m.threadId ?? m.messageIdHeader }).where(eq(schema.emailMessages.id, m.id));
  if (conversationId) await db.update(schema.conversations).set({ lastMessageAt: now }).where(eq(schema.conversations.id, conversationId));
  if (m.campaignLeadId && m.kind === "sequence") {
    const seqs = await db.select().from(schema.emailSequences).where(eq(schema.emailSequences.campaignLeadId, m.campaignLeadId));
    const next = seqs.find((s) => s.step === (m.step ?? 0) + 1);
    await db.update(schema.campaignLeads).set(next ? { currentStep: next.step, nextSendAt: new Date(now.getTime() + next.delayDays * 86_400_000) } : { status: "completed", nextSendAt: null }).where(and(eq(schema.campaignLeads.id, m.campaignLeadId), eq(schema.campaignLeads.status, "active")));
    if (!next) await maybeCompleteCampaign(m.campaignLeadId);
  }
}

async function maybeCompleteCampaign(campaignLeadId: string) {
  const [cl] = await db.select().from(schema.campaignLeads).where(eq(schema.campaignLeads.id, campaignLeadId));
  const [{ open }] = await db.select({ open: sql<number>`count(*)` }).from(schema.campaignLeads).where(and(eq(schema.campaignLeads.campaignId, cl.campaignId), inArray(schema.campaignLeads.status, ["active", "approved", "pending_approval", "draft"])));
  if (!open) await db.update(schema.campaigns).set({ status: "completed", completedAt: new Date() }).where(and(eq(schema.campaigns.id, cl.campaignId), eq(schema.campaigns.status, "active")));
}
