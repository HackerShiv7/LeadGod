import { beforeAll, describe, expect, it } from "vitest";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { addContactToCampaign, startCampaign, suppress } from "@/lib/campaigns/service";
import { sendTick } from "@/lib/sending/queue";
import { ingestInbound } from "@/lib/replies/ingest";
import { metrics, lastDays } from "@/lib/automation/analytics";
import { runAutopilot } from "@/lib/automation/autopilot";

let ws = "", companyId = "", acctId = "", campaignId = "";
const S = schema;

beforeAll(async () => {
  const [u] = await db.insert(S.users).values({ email: "t@t.test", name: "T", passwordHash: "x" }).returning();
  const [w] = await db.insert(S.workspaces).values({ name: "W" }).returning();
  await db.insert(S.memberships).values({ userId: u.id, workspaceId: w.id, role: "owner" });
  ws = w.id;
  const [c] = await db.insert(S.companies).values({ workspaceId: ws, name: "Acme", website: "https://acme.test" }).returning();
  companyId = c.id;
  await db.insert(S.companyProfiles).values({ workspaceId: ws, companyId, productsServices: "Booking software for clinics", targetIndustries: ["dental clinic"], targetRegions: ["Austin"], senderName: "Jo Park", postalAddress: "1 Main St, Austin TX" });
  await db.insert(S.autopilotSettings).values({ workspaceId: ws, companyId, minFitScore: 1, dailyLeadLimit: 2 });
  const [a] = await db.insert(S.emailAccounts).values({ workspaceId: ws, provider: "dryrun", email: "dry@leadpilot.local", dailyLimit: 100, hourlyLimit: 100 }).returning();
  acctId = a.id;
});

describe("end-to-end on demo providers", () => {
  it("discovers, analyses and verifies demo leads, labeled as demo", async () => {
    const job = await createDiscoveryJob({ workspaceId: ws, companyId, kind: "exploration", provider: "demo", actor: { type: "user" } });
    expect(job.status).toBe("pending");
    const r = await executeJob(job.id);
    expect(r!.added).toBeGreaterThan(0);
    const leads = await db.select().from(S.discoveredCompanies).where(eq(S.discoveredCompanies.workspaceId, ws));
    expect(leads.every((l) => l.isDemo && l.domain?.endsWith(".example"))).toBe(true);
    expect(leads.every((l) => l.status !== "new")).toBe(true);
    const contacts = await db.select().from(S.contacts).where(eq(S.contacts.workspaceId, ws));
    expect(contacts.length).toBeGreaterThan(0);
    expect(contacts.every((c) => c.isDemo)).toBe(true);
  });

  it("is idempotent: re-running a finished job does nothing and rediscovery adds no duplicates", async () => {
    const [job] = await db.select().from(S.discoveryJobs).where(eq(S.discoveryJobs.workspaceId, ws));
    expect(await executeJob(job.id)).toBeNull();
    const before = (await db.select().from(S.discoveredCompanies).where(eq(S.discoveredCompanies.workspaceId, ws))).length;
    await expect(createDiscoveryJob({ workspaceId: ws, companyId, kind: "exploration", provider: "demo", actor: { type: "user" } })).rejects.toThrow(/No searches could be planned/); // template exploration never repeats a query
    const j2 = await createDiscoveryJob({ workspaceId: ws, companyId, kind: "manual", provider: "demo", actor: { type: "user" } });
    await executeJob(j2.id, { analyze: false });
    const after = (await db.select().from(S.discoveredCompanies).where(eq(S.discoveredCompanies.workspaceId, ws))).length;
    expect(after - before).toBeLessThanOrEqual(before); // new batch uses a new salt; none of the first batch is duplicated
    const refs = (await db.select().from(S.discoveredCompanies)).map((l) => `${l.companyId}|${l.source}|${l.sourceRef}`);
    expect(new Set(refs).size).toBe(refs.length);
  });

  it("requires approval for paid providers and refuses without a key", async () => {
    await expect(createDiscoveryJob({ workspaceId: ws, companyId, kind: "manual", provider: "exa", actor: { type: "user" } })).rejects.toThrow(/EXA_API_KEY/);
  });

  it("won't start a campaign for unverified contacts, and starts one for verified demo contacts on dry run", async () => {
    const [camp] = await db.insert(S.campaigns).values({ workspaceId: ws, companyId, name: "Test", emailAccountId: acctId }).returning();
    campaignId = camp.id;
    const [guess] = await db.insert(S.contacts).values({ workspaceId: ws, discoveredCompanyId: (await db.select().from(S.discoveredCompanies))[0].id, fullName: "Guess Person", contactSource: "t", email: "guess@guess.test", emailStatus: "GUESS" }).returning();
    await addContactToCampaign(ws, campaignId, guess.id);
    await expect(startCampaign(ws, campaignId, "user1")).rejects.toThrow(/No lead is ready/);
    const [gcl] = await db.select().from(S.campaignLeads).where(eq(S.campaignLeads.contactId, guess.id));
    expect(gcl.status).toBe("blocked");
    expect(gcl.blockedReason).toMatch(/does not allow unconfirmed/i);

    const good = (await db.select().from(S.contacts).where(and(eq(S.contacts.workspaceId, ws), eq(S.contacts.emailStatus, "VERIFIED"))))[0];
    expect(good).toBeTruthy();
    await addContactToCampaign(ws, campaignId, good.id);
    const [c0] = await db.select().from(S.campaigns).where(eq(S.campaigns.id, campaignId));
    expect(c0.status).toBe("draft"); // nothing auto-activates
    const res = await startCampaign(ws, campaignId, "user1");
    expect(res.started).toBe(1);
  });

  it("sends step 1 as simulated, then follow-ups only after their delay", async () => {
    const r = await sendTick();
    expect(r.simulated).toBe(1);
    const msgs = await db.select().from(S.emailMessages).where(eq(S.emailMessages.workspaceId, ws));
    expect(msgs).toHaveLength(1);
    expect(msgs[0].status).toBe("simulated");
    expect(msgs[0].messageIdHeader).toMatch(/^<.+@.+>$/);
    expect((await sendTick()).simulated).toBe(0); // follow-up not due yet
    const later = new Date(Date.now() + 4 * 86_400_000);
    expect((await sendTick(later)).simulated).toBe(1);
  });

  it("analytics exclude simulated sends and demo leads", async () => {
    const m = await metrics(ws, lastDays(1));
    expect(m.sent).toBe(0);
    expect(m.discovered).toBe(0);
  });

  it("an unsubscribe reply suppresses immediately and stops the sequence", async () => {
    const [conv] = await db.select().from(S.conversations).where(eq(S.conversations.workspaceId, ws));
    const [out] = await db.select().from(S.emailMessages).where(and(eq(S.emailMessages.workspaceId, ws), eq(S.emailMessages.step, 0)));
    const r = await ingestInbound(ws, { accountId: acctId, from: conv.counterpartEmail, subject: "Re: x", body: "Please unsubscribe me.\n\n> quoted", messageId: "<in1@x>", inReplyTo: out.messageIdHeader, receivedAt: new Date() });
    expect("classification" in r && r.classification).toBe("unsubscribe");
    const sup = await db.select().from(S.suppressionList).where(eq(S.suppressionList.workspaceId, ws));
    expect(sup.map((s) => s.value)).toContain(conv.counterpartEmail.toLowerCase());
    const [cl] = await db.select().from(S.campaignLeads).where(eq(S.campaignLeads.id, conv.campaignLeadId!));
    expect(cl.status).toBe("unsubscribed");
    expect((await sendTick(new Date(Date.now() + 30 * 86_400_000))).simulated).toBe(0);
    expect((await ingestInbound(ws, { accountId: acctId, from: conv.counterpartEmail, subject: "Re: x", body: "again", messageId: "<in1@x>", receivedAt: new Date() }))).toEqual({ duplicate: true });
  });

  it("escalates sensitive replies without suggesting a draft", async () => {
    const good = (await db.select().from(S.contacts).where(and(eq(S.contacts.workspaceId, ws), eq(S.contacts.emailStatus, "VERIFIED"))))[1];
    await addContactToCampaign(ws, campaignId, good.id);
    await db.update(S.campaigns).set({ status: "draft" }).where(eq(S.campaigns.id, campaignId));
    await startCampaign(ws, campaignId, "user1");
    await sendTick();
    const [out] = await db.select().from(S.emailMessages).where(and(eq(S.emailMessages.toEmail, good.email!), eq(S.emailMessages.step, 0)));
    const r = await ingestInbound(ws, { accountId: acctId, from: good.email!, subject: "Re: x", body: "How did you get my data? I will contact my lawyer about GDPR.", messageId: "<in2@x>", inReplyTo: out.messageIdHeader, receivedAt: new Date() });
    expect("sensitive" in r && r.sensitive).toBe(true);
    const [rep] = await db.select().from(S.replies).where(eq(S.replies.providerMessageId, "<in2@x>"));
    expect(rep.suggestedDraft).toBeNull();
    const [conv] = await db.select().from(S.conversations).where(eq(S.conversations.id, rep.conversationId));
    expect(conv.escalated).toBe(true);
  });

  it("tenant isolation: another workspace sees none of this data", async () => {
    const [w2] = await db.insert(S.workspaces).values({ name: "Other" }).returning();
    const m = await metrics(w2.id, lastDays(30));
    expect(m.discovered + m.sent + m.replies).toBe(0);
    expect(await db.select().from(S.campaigns).where(eq(S.campaigns.workspaceId, w2.id))).toHaveLength(0);
  });

  it("autopilot never starts campaigns and respects the master switch", async () => {
    await db.update(S.companies).set({ systemEnabled: false }).where(eq(S.companies.id, companyId));
    expect(await runAutopilot(companyId, { force: true })).toMatchObject({ skipped: "master switch off" });
    await db.update(S.companies).set({ systemEnabled: true }).where(eq(S.companies.id, companyId));
    await suppress(ws, "x@y.test", "manual", "test");
    const before = await db.select().from(S.campaigns).where(and(eq(S.campaigns.workspaceId, ws), eq(S.campaigns.status, "active")));
    await runAutopilot(companyId, { force: true }).catch(() => {});
    const after = await db.select().from(S.campaigns).where(and(eq(S.campaigns.workspaceId, ws), eq(S.campaigns.status, "active")));
    expect(after.length).toBeLessThanOrEqual(before.length);
    const log = await db.select().from(S.auditLogs).where(and(eq(S.auditLogs.workspaceId, ws), eq(S.auditLogs.actorType, "autopilot")));
    expect(log.length).toBeGreaterThan(0);
  });
});
