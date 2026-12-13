import { and, desc, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activity, audit } from "@/lib/core/log";
import { suppress } from "@/lib/campaigns/service";
import { classifyReply, parseReturnDate, suggestDraft } from "./classify";

export type InboundMail = { accountId: string; from: string; subject: string; body: string; messageId: string; inReplyTo?: string | null; references?: string | null; receivedAt: Date };

const BOUNCE_FROM = /(mailer-daemon|postmaster)@/i;
const BOUNCE_SUBJ = /(undeliver|delivery status|returned mail|failure notice|delivery failure|could not be delivered)/i;

const stripQuoted = (b: string) => b.split(/\r?\n(?:>|On .+ wrote:|-{2,}\s*Original Message)/)[0].trim();

/** Match an inbound message to one of our outbound messages (Message-ID thread first, then address). */
async function findThread(ws: string, m: InboundMail) {
  const refs = [m.inReplyTo, ...(m.references?.split(/\s+/) ?? [])].filter(Boolean) as string[];
  for (const r of refs) {
    const [out] = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.workspaceId, ws), eq(schema.emailMessages.direction, "outbound"), eq(schema.emailMessages.messageIdHeader, r))).limit(1);
    if (out) return out;
  }
  const [out] = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.workspaceId, ws), eq(schema.emailMessages.direction, "outbound"), sql`lower(${schema.emailMessages.toEmail}) = ${m.from.toLowerCase()}`, sql`${schema.emailMessages.status} in ('sent','simulated')`)).orderBy(desc(schema.emailMessages.sentAt)).limit(1);
  return out ?? null;
}

/**
 * Store, thread and classify one inbound email, then apply safe side effects:
 * unsubscribe → immediate suppression, bounce → suppression, OOO → pause, any real reply → stop the sequence.
 * Sensitive messages are escalated and get no suggested draft.
 */
export async function ingestInbound(ws: string, m: InboundMail) {
  const [dupe] = await db.select({ id: schema.replies.id }).from(schema.replies).where(and(eq(schema.replies.workspaceId, ws), eq(schema.replies.providerMessageId, m.messageId))).limit(1);
  if (dupe) return { duplicate: true as const };

  if (BOUNCE_FROM.test(m.from) || BOUNCE_SUBJ.test(m.subject)) {
    const bounced = m.body.match(/[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g)?.find((e) => !BOUNCE_FROM.test(e));
    const out = bounced ? await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.workspaceId, ws), sql`lower(${schema.emailMessages.toEmail}) = ${bounced.toLowerCase()}`)).orderBy(desc(schema.emailMessages.sentAt)).limit(1) : [];
    if (bounced && out[0] && !/temporar|try again|mailbox full|quota/i.test(m.body)) {
      await db.update(schema.emailMessages).set({ status: "bounced", lastError: "Hard bounce reported by mail server" }).where(eq(schema.emailMessages.id, out[0].id));
      await suppress(ws, bounced, "bounce", "bounce-detection");
      await activity(ws, "email.bounced", `Bounce detected for ${bounced}`, { entityType: "email_message", entityId: out[0].id });
    }
    return { bounce: true as const };
  }

  const thread = await findThread(ws, m);
  if (!thread) return { unmatched: true as const }; // not a reply to anything we sent; ignore silently
  const body = stripQuoted(m.body) || m.body;
  const cls = await classifyReply(m.subject, body);

  let conversationId = thread.conversationId;
  if (!conversationId) {
    const [conv] = await db.insert(schema.conversations).values({ workspaceId: ws, contactId: thread.contactId, emailAccountId: m.accountId, campaignLeadId: thread.campaignLeadId, subject: m.subject, counterpartEmail: m.from.toLowerCase(), lastMessageAt: m.receivedAt }).returning();
    conversationId = conv.id;
  }
  const [cl] = thread.campaignLeadId ? await db.select().from(schema.campaignLeads).where(eq(schema.campaignLeads.id, thread.campaignLeadId)) : [];
  const [camp] = cl ? await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, cl.campaignId)) : [];
  const [profile] = camp ? await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, camp.companyId)) : [];
  const [contact] = thread.contactId ? await db.select().from(schema.contacts).where(eq(schema.contacts.id, thread.contactId)) : [];

  const draft = camp ? suggestDraft(cls, contact?.firstName ?? "", (profile?.senderName || camp.name).split(" ")[0], camp.cta) : null;
  const needs = cls.sensitive || ["interested", "meeting_request", "question", "referral", "other"].includes(cls.cls);
  const [msg] = await db.insert(schema.emailMessages).values({ workspaceId: ws, conversationId, emailAccountId: m.accountId, contactId: thread.contactId, campaignLeadId: thread.campaignLeadId, direction: "inbound", kind: "reply", toEmail: thread.fromEmail, fromEmail: m.from, subject: m.subject, body, status: "received", sentAt: m.receivedAt, messageIdHeader: m.messageId, inReplyTo: m.inReplyTo ?? null, threadId: thread.threadId, idempotencyKey: `in:${m.messageId}` }).onConflictDoNothing().returning();
  await db.insert(schema.replies).values({ workspaceId: ws, conversationId, emailMessageId: msg?.id, fromEmail: m.from.toLowerCase(), subject: m.subject, body, receivedAt: m.receivedAt, classification: cls.cls, confidence: cls.confidence, classifiedBy: cls.by, sensitive: cls.sensitive, sensitiveReason: cls.sensitiveReason, suggestedDraft: cls.sensitive ? null : draft, draftStatus: draft && !cls.sensitive ? "suggested" : "none", providerMessageId: m.messageId });
  await db.update(schema.conversations).set({ classification: cls.cls, needsAttention: needs, escalated: cls.sensitive, escalationReason: cls.sensitiveReason, lastMessageAt: m.receivedAt, status: cls.cls === "unsubscribe" || cls.cls === "not_interested" ? "closed" : "open" }).where(eq(schema.conversations.id, conversationId));

  // Side effects: safest action first.
  if (cls.cls === "unsubscribe") await suppress(ws, m.from, "unsubscribe", "reply");
  else if (cl) {
    if (cls.cls === "out_of_office") {
      const back = parseReturnDate(body);
      await db.update(schema.campaignLeads).set({ nextSendAt: back ? new Date(back.getTime() + 86_400_000) : new Date(Date.now() + 7 * 86_400_000) }).where(and(eq(schema.campaignLeads.id, cl.id), eq(schema.campaignLeads.status, "active")));
    } else {
      await db.update(schema.campaignLeads).set({ status: "replied", nextSendAt: null }).where(and(eq(schema.campaignLeads.id, cl.id), eq(schema.campaignLeads.status, "active")));
      await db.update(schema.emailMessages).set({ status: "cancelled", lastError: "Recipient replied" }).where(and(eq(schema.emailMessages.campaignLeadId, cl.id), eq(schema.emailMessages.status, "queued")));
    }
  }
  await audit(ws, { type: "system" }, "reply.classified", { type: "conversation", id: conversationId }, { cls: cls.cls, by: cls.by, sensitive: cls.sensitive });
  await activity(ws, `reply.${cls.cls}`, `Reply from ${m.from}: ${cls.cls.replace(/_/g, " ")}${cls.sensitive ? " (escalated)" : ""}`, { companyId: camp?.companyId, entityType: "conversation", entityId: conversationId });
  return { conversationId, classification: cls.cls, sensitive: cls.sensitive };
}
