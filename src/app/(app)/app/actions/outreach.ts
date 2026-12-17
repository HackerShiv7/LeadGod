"use server";
import { assertMailServer, validTimezone } from "@/lib/core/input-guard";
import { and, eq, inArray, sql } from "drizzle-orm";
import { randomUUID } from "node:crypto";
import { db, schema } from "@/lib/db";
import { run, str, num } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";
import { encryptJson } from "@/lib/core/crypto";
import { addContactToCampaign, ensureDraftCampaign, regenerateSequence, setCampaignPaused, startCampaign, submitForApproval, suppress } from "@/lib/campaigns/service";
import { testSmtp, type SmtpCreds } from "@/lib/sending/providers";
import { ingestInbound } from "@/lib/replies/ingest";
import { runAutopilot } from "@/lib/automation/autopilot";
import { saveAndSendDigest } from "@/lib/automation/digest";
import { sendTick } from "@/lib/sending/queue";
import { syncAccount } from "@/lib/replies/sync";

// ───────── Campaigns ─────────
export async function createCampaign(fd: FormData) {
  return run("/app/campaigns", async ({ ws, company, session }) => {
    if (!company) throw new Error("Create a company first.");
    const name = str(fd, "name") || `Campaign ${new Date().toISOString().slice(0, 10)}`;
    const [acct] = await db.select({ id: schema.emailAccounts.id }).from(schema.emailAccounts).where(and(eq(schema.emailAccounts.workspaceId, ws), eq(schema.emailAccounts.status, "active"))).limit(1);
    const [c] = await db.insert(schema.campaigns).values({ workspaceId: ws, companyId: company.id, name, emailAccountId: acct?.id ?? null }).returning();
    await audit(ws, { type: "user", id: session.user.id }, "campaign.created", { type: "campaign", id: c.id });
    return { msg: "Draft campaign created. Add leads to it.", to: `/app/campaigns/${c.id}` };
  });
}

export async function addToCampaign(fd: FormData) {
  const back = str(fd, "back") || "/app/campaigns";
  return run(back, async ({ ws, company }) => {
    const contactId = str(fd, "contactId");
    let campaignId = str(fd, "campaignId");
    const [contact] = await db.select().from(schema.contacts).where(and(eq(schema.contacts.id, contactId), eq(schema.contacts.workspaceId, ws)));
    if (!contact) throw new Error("Contact not found.");
    if (!campaignId) {
      const [lead] = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.id, contact.discoveredCompanyId));
      const c = await ensureDraftCampaign(ws, lead?.companyId ?? company!.id, { briefId: lead?.briefId });
      campaignId = c.id;
    }
    const { created } = await addContactToCampaign(ws, campaignId, contactId);
    return { msg: created ? "Added to a draft campaign with a generated 3-step sequence. Nothing is sent yet." : "Already in that campaign.", to: `/app/campaigns/${campaignId}` };
  });
}

export async function saveCampaignSettings(fd: FormData) {
  const id = str(fd, "id");
  return run(`/app/campaigns/${id}`, async ({ ws }) => {
    const delays = [0, num(fd, "delay1", 3), num(fd, "delay2", 5)].map((n) => Math.max(0, Math.min(30, Math.round(n))));
    // A campaign may only send through a mailbox of its own workspace.
    const mailbox = str(fd, "emailAccountId") || null;
    if (mailbox) { const [m] = await db.select({ id: schema.emailAccounts.id }).from(schema.emailAccounts).where(and(eq(schema.emailAccounts.id, mailbox), eq(schema.emailAccounts.workspaceId, ws))); if (!m) throw new Error("Mailbox not found."); }
    await db.update(schema.campaigns).set({
      name: str(fd, "name") || "Campaign", emailAccountId: mailbox, dailyLimit: Math.max(1, Math.min(500, num(fd, "dailyLimit", 20))),
      tone: str(fd, "tone") || "friendly, direct", cta: str(fd, "cta") || "Worth a 15-minute call next week?", followUpDelays: delays, allowRisky: str(fd, "allowRisky") === "on",
    }).where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.workspaceId, ws)));
    return { msg: "Settings saved." };
  });
}

export async function saveSequenceStep(fd: FormData) {
  const back = str(fd, "back");
  return run(back, async ({ ws }) => {
    const id = str(fd, "id");
    const subject = str(fd, "subject");
    const body = str(fd, "body");
    if (!subject || !body) throw new Error("Subject and body can't be empty.");
    const [s] = await db.select().from(schema.emailSequences).where(and(eq(schema.emailSequences.id, id), eq(schema.emailSequences.workspaceId, ws)));
    if (!s) throw new Error("Step not found.");
    const sent = await db.select({ id: schema.emailMessages.id }).from(schema.emailMessages).where(and(eq(schema.emailMessages.campaignLeadId, s.campaignLeadId), eq(schema.emailMessages.step, s.step), inArray(schema.emailMessages.status, ["sent", "simulated", "sending"]))).limit(1);
    if (sent.length) throw new Error("This step has already been sent.");
    await db.update(schema.emailSequences).set({ subject, body, delayDays: Math.max(0, Math.min(30, num(fd, "delayDays", s.delayDays))), generatedBy: "user", editedAt: new Date() }).where(eq(schema.emailSequences.id, id));
    return { msg: "Email saved." };
  });
}

export async function regenerate(fd: FormData) {
  const back = str(fd, "back");
  return run(back, async ({ ws }) => {
    const c = await regenerateSequence(ws, str(fd, "id"));
    return { msg: c.generatedBy === "ai" ? "Sequence regenerated with AI." : "Sequence regenerated from the template (no AI key configured)." };
  });
}

export async function removeCampaignLead(fd: FormData) {
  const back = str(fd, "back");
  return run(back, async ({ ws }) => {
    await db.delete(schema.campaignLeads).where(and(eq(schema.campaignLeads.id, str(fd, "id")), eq(schema.campaignLeads.workspaceId, ws), inArray(schema.campaignLeads.status, ["draft", "pending_approval", "blocked", "approved"])));
    return { msg: "Lead removed from the campaign." };
  });
}

export async function submitCampaign(fd: FormData) {
  const id = str(fd, "id");
  return run(`/app/campaigns/${id}`, async ({ ws, session }) => {
    const c = await submitForApproval(ws, id, { type: "user", id: session.user.id });
    if (!c) throw new Error("Only draft campaigns can be submitted.");
    return { msg: "Submitted for approval. Review everything, then start it." };
  });
}

/** The only path to an active campaign. Requires the explicit button press. */
export async function createAndStartCampaign(fd: FormData) {
  const id = str(fd, "id");
  return run(`/app/campaigns/${id}`, async ({ ws, session }) => {
    requireAccount(session);
    if (str(fd, "confirm") !== "yes") throw new Error("Tick the confirmation box to start.");
    const r = await startCampaign(ws, id, session.user.id);
    return { msg: `Campaign started: ${r.started} lead(s) will send within your limits and office hours${r.blocked.length ? `; ${r.blocked.length} were blocked (see reasons)` : ""}.` };
  });
}

export async function pauseResumeCampaign(fd: FormData) {
  const id = str(fd, "id");
  return run(`/app/campaigns/${id}`, async ({ ws, session }) => {
    const pause = str(fd, "pause") === "1";
    const c = await setCampaignPaused(ws, id, pause, session.user.id);
    if (!c) throw new Error("Nothing to change.");
    return { msg: pause ? "Campaign paused. Queued messages were cancelled." : "Campaign resumed." };
  });
}

export async function deleteCampaign(fd: FormData) {
  return run("/app/campaigns", async ({ ws }) => {
    const [c] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, str(fd, "id")), eq(schema.campaigns.workspaceId, ws)));
    if (!c) throw new Error("Not found.");
    if (c.status === "active") throw new Error("Pause the campaign before deleting it.");
    await db.delete(schema.campaigns).where(eq(schema.campaigns.id, c.id));
    return { msg: "Campaign deleted." };
  });
}

export async function sendNow() {
  return run("/app/outbox", async ({ session }) => {
    requireAccount(session);
    const r = await sendTick();
    return { msg: `Queue processed: ${r.sent} sent, ${r.simulated} simulated, ${r.deferred} deferred (limits/office hours), ${r.blocked} blocked, ${r.failed} failed.` };
  });
}

export async function cancelMessage(fd: FormData) {
  return run("/app/outbox", async ({ ws }) => {
    await db.update(schema.emailMessages).set({ status: "cancelled", lastError: "Cancelled by user" }).where(and(eq(schema.emailMessages.id, str(fd, "id")), eq(schema.emailMessages.workspaceId, ws), eq(schema.emailMessages.status, "queued")));
    return { msg: "Message cancelled." };
  });
}

// ───────── Mailboxes ─────────
export async function addDryRunMailbox(fd: FormData) {
  return run("/app/integrations", async ({ ws, session }) => {
    const email = str(fd, "email").toLowerCase() || "dryrun@leadpilot.local";
    await db.insert(schema.emailAccounts).values({ workspaceId: ws, provider: "dryrun", email, displayName: "Dry run (nothing is sent)", dailyLimit: 200, hourlyLimit: 100 }).onConflictDoNothing();
    await audit(ws, { type: "user", id: session.user.id }, "mailbox.added", null, { provider: "dryrun" });
    return { msg: "Dry-run mailbox added. Messages are recorded as 'simulated' and never delivered." };
  });
}

export async function addSmtpMailbox(fd: FormData) {
  return run("/app/integrations", async ({ ws, session }) => {
    requireAccount(session);
    const email = str(fd, "email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter the mailbox email address.");
    const creds: SmtpCreds = { kind: "smtp", host: str(fd, "host"), port: num(fd, "port", 587), secure: str(fd, "secure") === "on", user: str(fd, "user") || email, pass: String(fd.get("pass") ?? ""),
      ...(str(fd, "imapHost") ? { imap: { host: str(fd, "imapHost"), port: num(fd, "imapPort", 993), secure: true } } : {}) };
    if (!creds.host || !creds.pass) throw new Error("SMTP host and password are required.");
    await assertMailServer(creds.host, creds.port, "smtp");
    if (creds.imap) await assertMailServer(creds.imap.host, creds.imap.port, "imap");
    const timezone = validTimezone(str(fd, "timezone") || "America/New_York");
    try { await testSmtp(creds); } catch (e) { throw new Error(`Couldn't connect to the SMTP server: ${(e as Error).message}`); }
    await db.insert(schema.emailAccounts).values({ workspaceId: ws, provider: "smtp", email, displayName: str(fd, "displayName"), credentialsEnc: encryptJson(creds), dailyLimit: Math.max(1, Math.min(2000, num(fd, "dailyLimit", 30))), timezone })
      .onConflictDoUpdate({ target: [schema.emailAccounts.workspaceId, schema.emailAccounts.email], set: { credentialsEnc: encryptJson(creds), status: "active", lastError: null } });
    await audit(ws, { type: "user", id: session.user.id }, "mailbox.added", null, { provider: "smtp", email });
    return { msg: "SMTP mailbox connected and verified. Credentials are stored encrypted." };
  });
}

export async function updateMailbox(fd: FormData) {
  return run("/app/integrations", async ({ ws }) => {
    await db.update(schema.emailAccounts).set({
      dailyLimit: Math.max(1, Math.min(2000, num(fd, "dailyLimit", 30))), hourlyLimit: Math.max(1, Math.min(500, num(fd, "hourlyLimit", 10))),
      officeHoursStart: str(fd, "start") || "09:00", officeHoursEnd: str(fd, "end") || "17:00", timezone: validTimezone(str(fd, "timezone") || "America/New_York"),
      sendDays: fd.getAll("days").map(Number).filter((n) => n >= 0 && n <= 6), displayName: str(fd, "displayName"),
    }).where(and(eq(schema.emailAccounts.id, str(fd, "id")), eq(schema.emailAccounts.workspaceId, ws)));
    return { msg: "Mailbox limits saved." };
  });
}

export async function deleteMailbox(fd: FormData) {
  return run("/app/integrations", async ({ ws, session }) => {
    await db.delete(schema.emailAccounts).where(and(eq(schema.emailAccounts.id, str(fd, "id")), eq(schema.emailAccounts.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, "mailbox.deleted", { type: "email_account", id: str(fd, "id") });
    return { msg: "Mailbox removed and its credentials deleted." };
  });
}

export async function syncMailboxNow(fd: FormData) {
  return run("/app/integrations", async ({ ws, session }) => {
    requireAccount(session);
    const [a] = await db.select().from(schema.emailAccounts).where(and(eq(schema.emailAccounts.id, str(fd, "id")), eq(schema.emailAccounts.workspaceId, ws)));
    if (!a) throw new Error("Mailbox not found.");
    if (a.provider === "dryrun") throw new Error("A dry-run mailbox has no inbox. Use 'Simulate a reply' in Conversations.");
    const n = await syncAccount(a);
    return { msg: `Checked ${n} message(s).` };
  });
}

// ───────── Suppression ─────────
export async function addSuppression(fd: FormData) {
  return run("/app/settings", async ({ ws }) => {
    const v = str(fd, "value").toLowerCase();
    if (!v) throw new Error("Enter an email address or domain.");
    await suppress(ws, v, "manual", "user", v.includes("@") ? "email" : "domain");
    return { msg: `${v} will never be emailed.` };
  });
}
export async function removeSuppression(fd: FormData) {
  return run("/app/settings", async ({ ws, session }) => {
    await db.delete(schema.suppressionList).where(and(eq(schema.suppressionList.id, str(fd, "id")), eq(schema.suppressionList.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, "suppression.removed", null, { id: str(fd, "id") });
    return { msg: "Removed from the suppression list." };
  });
}

// ───────── Conversations ─────────
export async function approveReplyDraft(fd: FormData) {
  const convId = str(fd, "conversationId");
  return run(`/app/conversations/${convId}`, async ({ ws, session }) => {
    requireAccount(session);
    const [r] = await db.select().from(schema.replies).where(and(eq(schema.replies.id, str(fd, "replyId")), eq(schema.replies.workspaceId, ws)));
    if (!r) throw new Error("Reply not found.");
    if (r.sensitive) throw new Error("This reply was escalated as sensitive. Write your own response outside the AI flow.");
    const body = str(fd, "body");
    if (!body) throw new Error("Write a reply first.");
    // The thread and the mailbox must belong to this workspace, and the reply must belong to the thread: ids from the form are never trusted on their own.
    const [conv] = await db.select().from(schema.conversations).where(and(eq(schema.conversations.id, convId), eq(schema.conversations.workspaceId, ws)));
    if (!conv || r.conversationId !== conv.id) throw new Error("Conversation not found.");
    const [acct] = conv.emailAccountId ? await db.select().from(schema.emailAccounts).where(and(eq(schema.emailAccounts.id, conv.emailAccountId), eq(schema.emailAccounts.workspaceId, ws))) : [];
    if (!acct) throw new Error("The mailbox for this thread no longer exists.");
    const [last] = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.conversationId, convId), eq(schema.emailMessages.direction, "inbound"))).orderBy(sql`${schema.emailMessages.sentAt} desc`).limit(1);
    await db.insert(schema.emailMessages).values({ workspaceId: ws, conversationId: convId, emailAccountId: acct.id, contactId: conv.contactId, campaignLeadId: conv.campaignLeadId, kind: "reply", toEmail: conv.counterpartEmail, fromEmail: acct.email, subject: r.subject.startsWith("Re:") ? r.subject : `Re: ${r.subject}`, body, status: "queued", scheduledFor: new Date(), messageIdHeader: `<${randomUUID()}@${acct.email.split("@")[1]}>`, inReplyTo: last?.messageIdHeader ?? null, idempotencyKey: `reply:${r.id}` }).onConflictDoNothing();
    await db.update(schema.replies).set({ draftStatus: "approved", suggestedDraft: body }).where(eq(schema.replies.id, r.id));
    await audit(ws, { type: "user", id: session.user.id }, "reply.approved", { type: "reply", id: r.id });
    return { msg: "Reply approved and queued. It's sent through the same limits and suppression checks." };
  });
}

export async function dismissReplyDraft(fd: FormData) {
  const convId = str(fd, "conversationId");
  return run(`/app/conversations/${convId}`, async ({ ws }) => {
    await db.update(schema.replies).set({ draftStatus: "dismissed" }).where(and(eq(schema.replies.id, str(fd, "replyId")), eq(schema.replies.workspaceId, ws)));
    await db.update(schema.conversations).set({ needsAttention: false }).where(and(eq(schema.conversations.id, convId), eq(schema.conversations.workspaceId, ws)));
    return { msg: "Marked as handled." };
  });
}

export async function closeConversation(fd: FormData) {
  const convId = str(fd, "id");
  return run(`/app/conversations/${convId}`, async ({ ws }) => {
    await db.update(schema.conversations).set({ status: str(fd, "close") === "1" ? "closed" : "open", needsAttention: false }).where(and(eq(schema.conversations.id, convId), eq(schema.conversations.workspaceId, ws)));
    return { msg: "Conversation updated." };
  });
}

/** Rehearsal tool: inject an inbound reply into a thread that was sent via the dry-run mailbox. Labeled in the UI. */
export async function simulateInbound(fd: FormData) {
  const convId = str(fd, "conversationId");
  return run(`/app/conversations/${convId}`, async ({ ws }) => {
    const [conv] = await db.select().from(schema.conversations).where(and(eq(schema.conversations.id, convId), eq(schema.conversations.workspaceId, ws)));
    const [acct] = conv?.emailAccountId ? await db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.id, conv.emailAccountId)) : [];
    if (!conv || acct?.provider !== "dryrun") throw new Error("Replies can only be simulated on dry-run mailbox threads.");
    const [out] = await db.select().from(schema.emailMessages).where(and(eq(schema.emailMessages.conversationId, convId), eq(schema.emailMessages.direction, "outbound"))).orderBy(sql`${schema.emailMessages.sentAt} desc`).limit(1);
    const r = await ingestInbound(ws, { accountId: acct.id, from: conv.counterpartEmail, subject: `Re: ${conv.subject}`, body: str(fd, "body"), messageId: `<sim-${randomUUID()}@leadpilot.local>`, inReplyTo: out?.messageIdHeader, receivedAt: new Date() });
    return { msg: "classification" in r && r.classification ? `Simulated reply classified as "${r.classification.replace(/_/g, " ")}"${r.sensitive ? " and escalated" : ""}.` : "Reply could not be matched to a sent message." };
  });
}

// ───────── Autopilot & digests ─────────
export async function saveAutopilot(fd: FormData) {
  return run("/app/autopilot", async ({ ws, session, company }) => {
    if (!company) throw new Error("Create a company first.");
    if (str(fd, "enabled") === "on") requireAccount(session);
    await db.update(schema.autopilotSettings).set({
      enabled: str(fd, "enabled") === "on", runHour: Math.max(0, Math.min(23, num(fd, "runHour", 10))), timezone: str(fd, "timezone") || "America/New_York",
      dailyLeadLimit: Math.max(1, Math.min(1000, num(fd, "dailyLeadLimit", 100))), minFitScore: Math.max(1, Math.min(10, num(fd, "minFitScore", 7))),
      targetCampaignIds: fd.getAll("targetCampaignIds").map(String), freshCopy: str(fd, "freshCopy") === "on", digestEmail: str(fd, "digestEmail"),
      manualApproval: str(fd, "manualApproval") === "on", discoveryEnabled: str(fd, "discoveryEnabled") === "on",
    }).where(and(eq(schema.autopilotSettings.companyId, company.id), eq(schema.autopilotSettings.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, "autopilot.configured", { type: "company", id: company.id }, { enabled: str(fd, "enabled") === "on", manual: str(fd, "manualApproval") === "on" });
    return { msg: "Autopilot settings saved." };
  });
}

export async function runAutopilotNow() {
  return run("/app/autopilot", async ({ ws, company, session }) => {
    if (!company) throw new Error("Create a company first.");
    await audit(ws, { type: "user", id: session.user.id }, "autopilot.manual_run", { type: "company", id: company.id });
    const r = await runAutopilot(company.id, { force: true });
    return { msg: "skipped" in r ? `Skipped: ${r.skipped}.` : `Run complete: ${r.discovered} discovered, ${r.analyzed} analysed, ${r.added} lead(s) prepared, ${r.regenerated} fresh sequence(s).` };
  });
}

export async function generateDigests() {
  return run("/app/reports", async ({ ws, company }) => {
    if (company) await saveAndSendDigest(ws, "company", company.id, null);
    await saveAndSendDigest(ws, "global", null, null);
    return { msg: "Digests generated from the last 24 hours of stored events." };
  });
}
