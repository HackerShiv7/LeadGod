import { and, eq, gte } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { decrypt } from "@/lib/core/crypto";
import { sendTemplate } from "./cloud";
import { canHaveWhatsApp, toE164 } from "./phone";
import { billingOn, credit, debit, priceOf } from "@/lib/billing/wallet";

const fill = (t: string, name: string, demo: string) => t.replaceAll("{name}", name.trim().split(/\s+/)[0] || "there").replaceAll("{full_name}", name).replaceAll("{demo}", demo).trim();

/** Sends the connected template to each lead once. Charges per message, refunds a failed one, skips numbers already messaged in 30 days. */
export async function deliverWhatsApp(o: { ws: string; leads: (typeof schema.discoveredCompanies.$inferSelect)[]; p1: string; p2: string; demo: string }) {
  const [acct] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, o.ws));
  if (!acct) throw new Error("Connect your WhatsApp Business number first.");
  const recent = await db.select({ p: schema.whatsappMessages.toPhone }).from(schema.whatsappMessages)
    .where(and(eq(schema.whatsappMessages.workspaceId, o.ws), eq(schema.whatsappMessages.status, "sent"), gte(schema.whatsappMessages.createdAt, new Date(Date.now() - 30 * 86_400_000))));
  const seen = new Set(recent.map((r) => r.p));
  const token = decrypt(acct.tokenEnc);
  const price = billingOn() ? priceOf("whatsapp") : 0;
  const out = { sent: 0, skipped: 0, failed: 0, broke: false };
  for (const l of o.leads) {
    const to = l.phone ? toE164(l.phone) : null;
    if (!to || !canHaveWhatsApp(to) || seen.has(to)) { out.skipped++; continue; }
    const ref = `wa:${l.id}:${Date.now()}`;
    if (price && !(await debit(o.ws, price, ref, `WhatsApp to ${l.name}`.slice(0, 80)))) { out.broke = true; break; }
    const params = [o.p1, o.p2].map((t) => fill(t, l.name, o.demo)).filter(Boolean);
    try {
      const r = await sendTemplate({ phoneNumberId: acct.phoneNumberId, token, to, template: acct.templateName, lang: acct.templateLang, params });
      await db.insert(schema.whatsappMessages).values({ workspaceId: o.ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "sent", providerMessageId: r.id, costPaise: price });
      seen.add(to); out.sent++;
    } catch (e) {
      if (price) await credit(o.ws, price, "refund", `refund:${ref}`, "WhatsApp failed, refunded");
      await db.insert(schema.whatsappMessages).values({ workspaceId: o.ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "failed", error: (e as Error).message.slice(0, 300) });
      out.failed++;
    }
  }
  return out;
}
