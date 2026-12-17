import { describe, expect, it } from "vitest";
import { eq, like } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { assertMailServer, localPath, validTimezone } from "@/lib/core/input-guard";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { addContactToCampaign } from "@/lib/campaigns/service";
import { credit, debit, balance } from "@/lib/billing/wallet";
import { settleOrder } from "@/lib/billing/settle";
import { verifyCheckout, verifyWebhook } from "@/lib/billing/razorpay";

describe("parameter tampering", () => {
  it("keeps redirects on this site", () => {
    for (const bad of ["//evil.example", "/..//evil.example", "https://x//evil.example", "/\\evil.example", "javascript:alert(1)"]) expect(localPath(bad)).toBe("/app");
    expect(localPath("/app/people?q=a")).toBe("/app/people?q=a");
  });
  it("refuses internal hosts and odd ports as a mail server", async () => {
    for (const [h, p] of [["127.0.0.1", 587], ["169.254.169.254", 587], ["10.0.0.5", 25], ["localhost", 587], ["8.8.8.8", 3000], ["a.com/x", 587]] as const) await expect(assertMailServer(h, p, "smtp")).rejects.toThrow();
  });
  it("refuses an unknown timezone", () => {
    expect(() => validTimezone("Nope/Where")).toThrow();
    expect(validTimezone("Asia/Kolkata")).toBe("Asia/Kolkata");
  });
  it("cannot touch another workspace's campaign", async () => {
    const a = await createGuestWorkspace("example.com", ""), b = await createGuestWorkspace("example.net", "");
    const [c] = await db.insert(schema.campaigns).values({ workspaceId: a.workspace.id, companyId: a.company.id, name: "A" }).returning();
    await expect(addContactToCampaign(b.workspace.id, c.id, "x")).rejects.toThrow("Campaign not found");
  });
});

describe("payment tampering", () => {
  it("never accepts a forged signature", () => {
    expect(verifyCheckout("order_1", "pay_1", "0".repeat(64))).toBe(false);
    expect(verifyWebhook('{"event":"order.paid"}', "0".repeat(64))).toBe(false);
    expect(verifyWebhook("{}", null)).toBe(false);
  });
  it("cannot settle another workspace's order, or credit twice, or overspend", async () => {
    const a = await createGuestWorkspace("example.org", ""), ws = a.workspace.id;
    const [u] = await db.select().from(schema.memberships).where(eq(schema.memberships.workspaceId, ws));
    await db.insert(schema.paymentOrders).values({ id: "LG_sec_1", workspaceId: ws, userId: u.userId, amountPaise: 200_000 });
    expect(await settleOrder("LG_sec_1", "someone-else")).toBe("unknown");
    expect(await credit(ws, 500, "topup", "topup:x")).toBe(true);
    expect(await credit(ws, 500, "topup", "topup:x")).toBe(false);
    expect(await credit(ws, -500, "topup", "topup:y")).toBe(false);
    const spent = await Promise.all([1, 2, 3, 4].map((n) => debit(ws, 400, `c${n}`)));
    expect(spent.filter(Boolean)).toHaveLength(1);
    expect(await balance(ws)).toBe(100);
  });
  it("treats SQL in search text as plain text", async () => {
    const rows = await db.select().from(schema.companies).where(like(schema.companies.name, "%' OR 1=1; DROP TABLE users; --%"));
    expect(rows).toHaveLength(0);
    expect((await db.select().from(schema.users).limit(1)).length).toBe(1);
  });
});
