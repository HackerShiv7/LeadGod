"use server";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { run, str } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";
import { rateLimit } from "@/lib/auth/rate-limit";
import { parseListFile, personalise } from "@/lib/lists/parse";
import { batchPeople, saveBatch, validBatch, verifyBatch } from "@/lib/lists/batch";
import { isSuppressed } from "@/lib/campaigns/service";
import { enqueue } from "@/lib/jobs/queue";
import { whatsappRunning } from "@/lib/lists/whatsapp-job";
import { balance, billingOn, priceOf } from "@/lib/billing/wallet";

const BACK = "/app/list";
const MAX_BYTES = 1_000_000;

export async function importList(fd: FormData) {
  return run(BACK, async ({ ws, session, company }) => {
    requireAccount(session);
    if (!company) throw new Error("Create a company first.");
    if (str(fd, "permission") !== "yes") throw new Error("Tick the box to confirm you may contact these people.");
    if (!rateLimit(`import:${ws}`, 20, 60 * 60_000)) throw new Error("Too many uploads. Try again later.");
    const f = fd.get("file");
    if (!(f instanceof File) || !f.size) throw new Error("Choose an Excel or CSV file.");
    if (f.size > MAX_BYTES) throw new Error("That file is too large. Keep it under 1 MB.");
    const { people, skipped } = await parseListFile({ name: f.name, bytes: Buffer.from(await f.arrayBuffer()) });
    const { batch, suppressed } = await saveBatch(ws, company.id, people);
    await audit(ws, { type: "user", id: session.user.id }, "list.imported", null, { batch, people: people.length, skipped: skipped.length });
    after(() => verifyBatch(ws, batch).catch(() => {}));
    const note = [skipped.length ? `${skipped.length} row(s) skipped` : "", suppressed ? `${suppressed} on your do-not-contact list` : ""].filter(Boolean).join(", ");
    return { msg: `${people.length} people added${note ? ` (${note})` : ""}. Checking the email addresses now.`, to: `${BACK}?batch=${batch}` };
  });
}

/** One email to everyone in the list. It becomes a draft campaign: the user reviews it and starts it on the campaign page. */
export async function emailList(fd: FormData) {
  const batch = str(fd, "batch");
  return run(`${BACK}?batch=${batch}`, async ({ ws, session, company }) => {
    requireAccount(session);
    if (!company || !validBatch(batch)) throw new Error("List not found.");
    const subject = str(fd, "subject").slice(0, 200), body = str(fd, "body").slice(0, 5000);
    if (!subject || body.length < 10) throw new Error("Write a subject and a message first.");
    const [mailbox] = await db.select({ id: schema.emailAccounts.id }).from(schema.emailAccounts).where(and(eq(schema.emailAccounts.workspaceId, ws), eq(schema.emailAccounts.status, "active"))).limit(1);
    if (!mailbox) throw new Error("Connect a mailbox first (Integrations), so the email goes out from your own address.");
    const allowRisky = str(fd, "allowRisky") === "on";
    const people = (await batchPeople(ws, batch)).filter((r) => r.contact?.email && ["VERIFIED", ...(allowRisky ? ["RISKY", "GUESS"] : [])].includes(r.contact.emailStatus));
    const sendable = [];
    for (const r of people) if (!(await isSuppressed(ws, r.contact!.email!))) sendable.push(r.contact!);
    if (!sendable.length) throw new Error("No address is checked and ready yet. Wait for the checks to finish, or tick the box for unconfirmed addresses.");
    const [c] = await db.insert(schema.campaigns).values({ workspaceId: ws, companyId: company.id, name: `My list ${new Date().toISOString().slice(0, 10)}`, emailAccountId: mailbox.id, followUpDelays: [0], allowRisky }).returning();
    for (const ct of sendable) {
      const [cl] = await db.insert(schema.campaignLeads).values({ workspaceId: ws, campaignId: c.id, contactId: ct.id, addedBy: "user", status: "draft" }).returning();
      await db.insert(schema.emailSequences).values({ workspaceId: ws, campaignLeadId: cl.id, step: 0, subject: personalise(subject, ct.fullName), body: personalise(body, ct.fullName), delayDays: 0, generatedBy: "user" });
    }
    await audit(ws, { type: "user", id: session.user.id }, "list.email_drafted", { type: "campaign", id: c.id }, { recipients: sendable.length });
    return { msg: `Draft ready for ${sendable.length} people. Nothing is sent yet: review it, then press Create and Start Campaign.`, to: `/app/campaigns/${c.id}` };
  });
}

/** The approved template to everyone in the list who has a mobile number. */
export async function whatsappList(fd: FormData) {
  const batch = str(fd, "batch");
  return run(`${BACK}?batch=${batch}`, async ({ ws, session }) => {
    requireAccount(session);
    if (!validBatch(batch)) throw new Error("List not found.");
    if (str(fd, "consent") !== "yes") throw new Error("Tick the box to confirm these people may be messaged on WhatsApp.");
    if (!rateLimit(`wasend:${ws}`, 100, 60 * 60_000)) throw new Error("Hourly WhatsApp limit reached. Try again later.");
    const [acct] = await db.select({ id: schema.whatsappAccounts.workspaceId }).from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
    if (!acct) throw new Error("Connect your WhatsApp Business number first.");
    if (!(await batchPeople(ws, batch)).some((r) => r.lead.phone)) throw new Error("No phone numbers in this list.");
    if (await whatsappRunning(ws, batch)) throw new Error("This list is already being sent. Check the progress below.");
    if (billingOn() && (await balance(ws)) < priceOf("whatsapp")) throw new Error("Add money to your balance first.");
    await enqueue("whatsapp.list", { batch, p1: str(fd, "p1"), p2: str(fd, "p2"), offset: 0, speed: str(fd, "speed") === "fast" ? "fast" : "careful" }, { workspaceId: ws, key: `walist:${batch}:0:${Date.now()}`, maxAttempts: 1 });
    await audit(ws, { type: "user", id: session.user.id }, "list.whatsapp_started", null, { batch, speed: str(fd, "speed") === "fast" ? "fast" : "careful" });
    return { msg: "Sending started in the background. You can leave this page; progress shows below." };
  });
}
