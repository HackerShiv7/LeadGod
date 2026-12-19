import { and, eq, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { decrypt } from "@/lib/core/crypto";
import { sendTemplate } from "./cloud";
import { canHaveWhatsApp, toE164 } from "./phone";
import { billingOn, credit, debit, priceOf } from "@/lib/billing/wallet";

/** Careful: one message at a time with a pause, so the number's quality rating is protected. Fast: about 20 at a time. */
export const SPEEDS = { careful: { parallel: 1, pauseMs: 1500 }, fast: { parallel: 20, pauseMs: 0 } } as const;
const fill = (t: string, name: string, demo: string) => t.replaceAll("{name}", name.trim().split(/\s+/)[0] || "there").replaceAll("{full_name}", name).replaceAll("{demo}", demo).trim();

/** Sends the connected template to each lead once. Charges per message, refunds a failed one, skips numbers already messaged in 30 days. */
export async function deliverWhatsApp(o: { ws: string; leads: (typeof schema.discoveredCompanies.$inferSelect)[]; p1: string; p2: string; demo: string; speed?: keyof typeof SPEEDS; pauseMs?: number }) {
  const mode = SPEEDS[o.speed ?? "careful"], pauseMs = o.pauseMs ?? mode.pauseMs;
  const [acct] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, o.ws));
  if (!acct) throw new Error("Connect your WhatsApp Business number first.");
  const recent = await db.select({ p: schema.whatsappMessages.toPhone }).from(schema.whatsappMessages)
    .where(and(eq(schema.whatsappMessages.workspaceId, o.ws), eq(schema.whatsappMessages.status, "sent"), gte(schema.whatsappMessages.createdAt, new Date(Date.now() - 30 * 86_400_000))));
  const seen = new Set(recent.map((r) => r.p));
  const token = decrypt(acct.tokenEnc);
  const price = billingOn() ? priceOf("whatsapp") : 0;
  const out = { sent: 0, skipped: 0, failed: 0, broke: false };
  const one = async (l: (typeof o.leads)[number]) => {
    if (out.broke) return;
    const to = l.phone ? toE164(l.phone) : null;
    if (!to || !canHaveWhatsApp(to) || seen.has(to)) { out.skipped++; return; }
    seen.add(to); // reserved before sending, so the same number in two parallel sends is messaged once
    const ref = `wa:${l.id}:${Date.now()}`;
    if (price && !(await debit(o.ws, price, ref, `WhatsApp to ${l.name}`.slice(0, 80)))) { seen.delete(to); out.broke = true; return; }
    const params = [o.p1, o.p2].map((t) => fill(t, l.name, o.demo)).filter(Boolean);
    try {
      const r = await sendTemplate({ phoneNumberId: acct.phoneNumberId, token, to, template: acct.templateName, lang: acct.templateLang, params });
      await db.insert(schema.whatsappMessages).values({ workspaceId: o.ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "sent", providerMessageId: r.id, costPaise: price });
      out.sent++;
    } catch (e) {
      seen.delete(to);
      if (price) await credit(o.ws, price, "refund", `refund:${ref}`, "WhatsApp failed, refunded");
      await db.insert(schema.whatsappMessages).values({ workspaceId: o.ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "failed", error: (e as Error).message.slice(0, 300) });
      out.failed++;
    }
    if (pauseMs) await new Promise((r) => setTimeout(r, pauseMs));
  };
    for (let i = 0; i < o.leads.length && !out.broke; i += mode.parallel) await Promise.all(o.leads.slice(i, i + mode.parallel).map(one));
  return out;
}
