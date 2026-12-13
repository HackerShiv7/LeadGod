import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { ensureDraftCampaign, startCampaign } from "@/lib/campaigns/service";
import { verifyPassword } from "@/lib/auth/password";

describe("guest workspaces", () => {
  it("creates a flagged guest with a company and a password that can never match", async () => {
    const g = await createGuestWorkspace("https://example.com");
    expect(g.user.isGuest).toBe(true);
    expect(g.user.email).toMatch(/@guest\.invalid$/);
    expect(await verifyPassword("", g.user.passwordHash)).toBe(false);
    expect(await verifyPassword("!", g.user.passwordHash)).toBe(false);
    const [co] = await db.select().from(schema.companies).where(eq(schema.companies.id, g.company.id));
    expect(co.workspaceId).toBe(g.workspace.id);
  });
  it("refuses private addresses, so guests cannot probe internal hosts", async () => {
    await expect(createGuestWorkspace("http://127.0.0.1:8080")).rejects.toThrow();
  });
  it("can never start a campaign (send gate), whatever the caller", async () => {
    const g = await createGuestWorkspace("https://example.org");
    const camp = await ensureDraftCampaign(g.workspace.id, g.company.id, {});
    await expect(startCampaign(g.workspace.id, camp.id, g.user.id)).rejects.toThrow(/account to send/i);
    const [after] = await db.select().from(schema.campaigns).where(eq(schema.campaigns.id, camp.id));
    expect(after.status).toBe("draft");
  });
  it("a claimed account (isGuest false) passes the guest check and reaches the normal rules", async () => {
    const g = await createGuestWorkspace("https://example.net");
    await db.update(schema.users).set({ isGuest: false }).where(eq(schema.users.id, g.user.id));
    const camp = await ensureDraftCampaign(g.workspace.id, g.company.id, {});
    await expect(startCampaign(g.workspace.id, camp.id, g.user.id)).rejects.toThrow(/at least one lead/i);
  });
});
