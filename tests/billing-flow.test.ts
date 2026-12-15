import { beforeAll, describe, expect, it, vi } from "vitest";
import { and, eq } from "drizzle-orm";

// The mailbox provider and Razorpay are replaced so no real mail is sent and no real money is touched.
let sendMode: "ok" | "fail" = "ok";
vi.mock("@/lib/sending/providers", async (orig) => ({
  ...(await orig<typeof import("@/lib/sending/providers")>()),
  sendViaAccount: async () => { if (sendMode === "fail") throw new Error("temporary network error"); return { providerMessageId: "pm-1", simulated: false }; },
}));
let razorpayOrder: { id: string; status: string; amount: number; amount_paid: number; currency: string } | null = null;
vi.mock("@/lib/billing/razorpay", async (orig) => ({ ...(await orig<typeof import("@/lib/billing/razorpay")>()), fetchOrder: async () => razorpayOrder }));

import { db, schema } from "@/lib/db";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { addContactToCampaign, startCampaign } from "@/lib/campaigns/service";
import { sendTick } from "@/lib/sending/queue";
import { balance, billingOn, credit, debit, priceOf } from "@/lib/billing/wallet";
import { settleOrder } from "@/lib/billing/settle";

const S = schema;
let ws = "", companyId = "", campaignId = "";

beforeAll(async () => {
  const [u] = await db.insert(S.users).values({ email: "bill@t.test", name: "B", passwordHash: "x" }).returning();
  const [w] = await db.insert(S.workspaces).values({ name: "Bill" }).returning();
  await db.insert(S.memberships).values({ userId: u.id, workspaceId: w.id, role: "owner" });
  ws = w.id;
  const [c] = await db.insert(S.companies).values({ workspaceId: ws, name: "Bill Co", website: "https://bill.test" }).returning();
  companyId = c.id;
  await db.insert(S.companyProfiles).values({ workspaceId: ws, companyId, productsServices: "Booking software for clinics", targetIndustries: ["dental clinic"], targetRegions: ["Austin"], senderName: "Sam", postalAddress: "1 Test Street" });
});

describe("pipeline then paid sending with the prepaid balance", () => {
  it("billing is on (a gateway is configured) and an email costs 50 paise", () => {
    expect(billingOn()).toBe(true);
    expect(priceOf("email")).toBe(50);
  });

  it("runs discovery, analysis and verification, then starts a campaign on a real (non dry-run) mailbox", async () => {
    const job = await createDiscoveryJob({ workspaceId: ws, companyId, kind: "exploration", provider: "demo", actor: { type: "user" } });
    const r = await executeJob(job.id);
    expect(r!.added).toBeGreaterThan(0);
    // Demo contacts are refused on a real mailbox (a safety rule), so the paying customer's lead is a real, verified one added directly.
    const [lead] = await db.insert(S.discoveredCompanies).values({ workspaceId: ws, companyId, name: "Real Dental", domain: "realdental.test", website: "https://realdental.test", source: "osm", sourceRef: "node/1", status: "qualified", isDemo: false, fitScore: 8 }).returning();
    await db.insert(S.contacts).values({ workspaceId: ws, discoveredCompanyId: lead.id, fullName: "Dr Real", title: "Owner", contactSource: "site", email: "owner@realdental.test", emailStatus: "VERIFIED", fitScore: 8, isDemo: false });
    const [a] = await db.insert(S.emailAccounts).values({ workspaceId: ws, provider: "smtp", email: "me@bill.test", dailyLimit: 100, hourlyLimit: 100, officeHoursStart: "00:00", officeHoursEnd: "23:59", sendDays: [0, 1, 2, 3, 4, 5, 6] }).returning();
    const [camp] = await db.insert(S.campaigns).values({ workspaceId: ws, companyId, name: "Paid", emailAccountId: a.id }).returning();
    campaignId = camp.id;
    const good = (await db.select().from(S.contacts).where(and(eq(S.contacts.workspaceId, ws), eq(S.contacts.emailStatus, "VERIFIED"), eq(S.contacts.isDemo, false))))[0];
    expect(good).toBeTruthy();
    await addContactToCampaign(ws, campaignId, good.id);
    expect((await startCampaign(ws, campaignId, "user1")).started).toBe(1);
  });

  it("with no balance the email is held, nothing is sent and nothing is charged", async () => {
    const r = await sendTick();
    expect(r.sent).toBe(0);
    expect(r.deferred).toBeGreaterThanOrEqual(1);
    expect(await balance(ws)).toBe(0);
    const [m] = await db.select().from(S.emailMessages).where(eq(S.emailMessages.workspaceId, ws));
    expect(m.status).toBe("queued");
    expect(m.lastError).toMatch(/balance/i);
  });

  it("a payment is credited once, even if the same payment is confirmed twice", async () => {
    await db.insert(S.paymentOrders).values({ id: "LG_test_order_1", workspaceId: ws, userId: "u", amountPaise: 200_000, gateway: "razorpay", paymentSessionId: "order_RZP1" });
    razorpayOrder = { id: "order_RZP1", status: "created", amount: 200_000, amount_paid: 0, currency: "INR" };
    expect(await settleOrder("LG_test_order_1")).toBe("pending");
    expect(await balance(ws)).toBe(0);
    razorpayOrder = { id: "order_RZP1", status: "paid", amount: 200_000, amount_paid: 200_000, currency: "INR" };
    expect(await settleOrder("LG_test_order_1")).toBe("paid");
    expect(await settleOrder("LG_test_order_1")).toBe("paid");
    expect(await balance(ws)).toBe(200_000);
    expect(await credit(ws, 200_000, "topup", "topup:LG_test_order_1")).toBe(false);
    expect(await balance(ws)).toBe(200_000);
  });

  it("an underpaid order is not credited", async () => {
    await db.insert(S.paymentOrders).values({ id: "LG_test_order_2", workspaceId: ws, userId: "u", amountPaise: 200_000, gateway: "razorpay", paymentSessionId: "order_RZP2" });
    razorpayOrder = { id: "order_RZP2", status: "paid", amount: 200_000, amount_paid: 100, currency: "INR" };
    expect(await settleOrder("LG_test_order_2")).toBe("pending");
    expect(await balance(ws)).toBe(200_000);
  });

  it("a failed send is refunded, so the balance is unchanged", async () => {
    sendMode = "fail";
    const later = new Date(Date.now() + 31 * 60_000);
    const r = await sendTick(later);
    expect(r.failed).toBe(1);
    expect(await balance(ws)).toBe(200_000);
    const tx = await db.select().from(S.walletTransactions).where(eq(S.walletTransactions.workspaceId, ws));
    expect(tx.filter((t) => t.kind === "charge")).toHaveLength(1);
    expect(tx.filter((t) => t.kind === "refund")).toHaveLength(1);
  });

  it("a successful send takes exactly 50 paise and records it", async () => {
    sendMode = "ok";
    const later = new Date(Date.now() + 2 * 3600_000);
    const r = await sendTick(later);
    expect(r.sent).toBe(1);
    expect(await balance(ws)).toBe(200_000 - 50);
    const tx = await db.select().from(S.walletTransactions).where(eq(S.walletTransactions.workspaceId, ws));
    const charges = tx.filter((t) => t.kind === "charge");
    expect(charges.at(-1)!.amountPaise).toBe(-50);
    expect(charges.at(-1)!.balanceAfterPaise).toBe(200_000 - 50);
  });

  it("money cannot go below zero", async () => {
    const left = await balance(ws);
    expect(await debit(ws, left + 1, "overspend")).toBe(false);
    expect(await balance(ws)).toBe(left);
  });
});
