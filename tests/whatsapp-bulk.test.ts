import { describe, expect, it, vi } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { encrypt } from "@/lib/core/crypto";
import { balance, credit } from "@/lib/billing/wallet";

const sent: string[] = [];
let inFlight = 0, peak = 0;
vi.mock("@/lib/whatsapp/cloud", () => ({
  sendTemplate: async (o: { to: string }) => { inFlight++; peak = Math.max(peak, inFlight); await new Promise((r) => setTimeout(r, 20)); inFlight--; sent.push(o.to); return { id: `m_${o.to}` }; },
  checkAccount: async () => ({ display: "x" }),
}));

describe("whatsapp to a list", () => {
  it("sends in parallel, once per number, and charges for each", async () => {
    const { deliverWhatsApp } = await import("@/lib/whatsapp/bulk");
    const g = await createGuestWorkspace("example.com", ""), ws = g.workspace.id;
    await db.insert(schema.whatsappAccounts).values({ workspaceId: ws, phoneNumberId: "12345678", tokenEnc: encrypt("t"), templateName: "hello", templateLang: "en", status: "active" });
    await credit(ws, 1_000_000, "topup", "t:seed");
    const leads = [];
    for (let n = 0; n < 45; n++) {
      const phone = `+9198765${String(10000 + (n % 40)).slice(1)}0`.slice(0, 13); // the last 5 repeat earlier numbers
      const [l] = await db.insert(schema.discoveredCompanies).values({ workspaceId: ws, companyId: g.company.id, name: `P${n}`, phone, source: "import", sourceRef: `t:${n}` }).returning();
      leads.push(l);
    }
    const out = await deliverWhatsApp({ ws, leads, p1: "{name}", p2: "", demo: "", speed: "fast" });
    expect(out.sent + out.skipped).toBe(45);
    expect(new Set(sent).size).toBe(sent.length);
    expect(peak).toBeGreaterThan(1);
    expect(peak).toBeLessThanOrEqual(20);
    expect((await db.select().from(schema.whatsappMessages).where(eq(schema.whatsappMessages.workspaceId, ws))).length).toBe(out.sent);
    expect(await balance(ws)).toBeLessThan(1_000_000);
  });
  it("careful mode sends one at a time", async () => {
    const { deliverWhatsApp } = await import("@/lib/whatsapp/bulk");
    const g = await createGuestWorkspace("example.net", ""), ws = g.workspace.id;
    await db.insert(schema.whatsappAccounts).values({ workspaceId: ws, phoneNumberId: "12345678", tokenEnc: encrypt("t"), templateName: "hello", templateLang: "en", status: "active" });
    await credit(ws, 1_000_000, "topup", "t:seed");
    const leads = [];
    for (let n = 0; n < 6; n++) { const [l] = await db.insert(schema.discoveredCompanies).values({ workspaceId: ws, companyId: g.company.id, name: `Q${n}`, phone: `+9199000${10000 + n}`, source: "import", sourceRef: `c:${n}` }).returning(); leads.push(l); }
    peak = 0;
    const out = await deliverWhatsApp({ ws, leads, p1: "x", p2: "", demo: "", pauseMs: 1 });
    expect(out.sent).toBe(6);
    expect(peak).toBe(1);
  });
});
