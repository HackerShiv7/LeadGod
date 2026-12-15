"use server";
import { and, eq, gte, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { run, str } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { encrypt, decrypt } from "@/lib/core/crypto";
import { audit } from "@/lib/core/log";
import { rateLimit } from "@/lib/auth/rate-limit";
import { readSite } from "@/lib/research/site";
import { checkAccount, sendTemplate } from "@/lib/whatsapp/cloud";
import { canHaveWhatsApp, toE164 } from "@/lib/whatsapp/phone";
import { billingOn, credit, debit, priceOf } from "@/lib/billing/wallet";

const BACK = "/app/whatsapp";
const MAX_PER_SEND = 20;

export async function saveWhatsApp(fd: FormData) {
  return run(BACK, async ({ ws, session }) => {
    requireAccount(session);
    const phoneNumberId = str(fd, "phoneNumberId").replace(/\D/g, "");
    if (phoneNumberId.length < 8) throw new Error("Enter the Phone number ID from your WhatsApp Business account (digits only).");
    const template = str(fd, "templateName");
    if (!/^[a-z0-9_]{1,200}$/.test(template)) throw new Error("Template name uses lowercase letters, digits and underscores, exactly as approved in WhatsApp Manager.");
    const lang = str(fd, "templateLang") || "en";
    if (!/^[a-z]{2,3}(_[A-Z]{2})?$/.test(lang)) throw new Error("Language code looks like en, en_US or hi.");
    const [old] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
    const tokenIn = str(fd, "token");
    const token = tokenIn || (old ? decrypt(old.tokenEnc) : "");
    if (!token) throw new Error("Paste your WhatsApp access token. It is stored encrypted and never shown again.");
    const chk = await checkAccount(phoneNumberId, token);
    const row = { workspaceId: ws, phoneNumberId, displayNumber: chk.display, tokenEnc: encrypt(token), templateName: template, templateLang: lang, status: "active" as const, lastError: null };
    await db.insert(schema.whatsappAccounts).values(row).onConflictDoUpdate({ target: schema.whatsappAccounts.workspaceId, set: row });
    await audit(ws, { type: "user", id: session.user.id }, "whatsapp.connected", null, { phoneNumberId });
    return { msg: `Connected${chk.display ? `: ${chk.display}` : ""}.` };
  });
}

export async function disconnectWhatsApp() {
  return run(BACK, async ({ ws, session }) => {
    requireAccount(session);
    await db.delete(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
    await audit(ws, { type: "user", id: session.user.id }, "whatsapp.disconnected");
    return { msg: "WhatsApp disconnected and the token deleted." };
  });
}

/** Looks for public business numbers on each lead's own website (tel: links and contact pages). Nothing behind a login is touched. */
export async function findPhones(fd: FormData) {
  return run(BACK, async ({ ws, session }) => {
    requireAccount(session);
    if (!rateLimit(`findphones:${ws}`, 30, 60 * 60_000)) throw new Error("Slow down: try again in a few minutes.");
    const ids = fd.getAll("lead").map(String).slice(0, MAX_PER_SEND);
    if (!ids.length) throw new Error("Tick at least one company.");
    const leads = await db.select().from(schema.discoveredCompanies).where(and(inArray(schema.discoveredCompanies.id, ids), eq(schema.discoveredCompanies.workspaceId, ws)));
    let found = 0;
    for (let i = 0; i < leads.length; i += 4) {
      await Promise.all(leads.slice(i, i + 4).map(async (l) => {
        if (l.phone || !l.website) return;
        try {
          const site = await readSite(l.website);
          const num = site.phones.map((p) => toE164(p)).find((p): p is string => Boolean(p));
          if (num) { await db.update(schema.discoveredCompanies).set({ phone: `+${num}` }).where(and(eq(schema.discoveredCompanies.id, l.id), eq(schema.discoveredCompanies.workspaceId, ws))); found++; }
        } catch { /* unreachable site: skip */ }
      }));
    }
    return { msg: found ? `Found ${found} number${found > 1 ? "s" : ""}.` : "No public phone numbers were found on those websites." };
  });
}

const fill = (t: string, name: string, demo: string) => t.replaceAll("{name}", name).replaceAll("{demo}", demo).trim();

export async function sendWhatsApp(fd: FormData) {
  return run(BACK, async ({ ws, session, company }) => {
    requireAccount(session);
    if (str(fd, "consent") !== "yes") throw new Error("Tick the box to confirm these businesses may be messaged on WhatsApp.");
    const [acct] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
    if (!acct) throw new Error("Connect your WhatsApp Business number first.");
    const ids = fd.getAll("lead").map(String).slice(0, MAX_PER_SEND);
    if (!ids.length) throw new Error("Tick at least one company with a phone number.");
    if (!rateLimit(`wasend:${ws}`, 100, 60 * 60_000)) throw new Error("Hourly WhatsApp limit reached. Try again later.");
    const [profile] = company ? await db.select({ b: schema.companyProfiles.bookingUrl }).from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, company.id)) : [];
    const leads = await db.select().from(schema.discoveredCompanies).where(and(inArray(schema.discoveredCompanies.id, ids), eq(schema.discoveredCompanies.workspaceId, ws)));
    const recent = await db.select({ p: schema.whatsappMessages.toPhone }).from(schema.whatsappMessages)
      .where(and(eq(schema.whatsappMessages.workspaceId, ws), eq(schema.whatsappMessages.status, "sent"), gte(schema.whatsappMessages.createdAt, new Date(Date.now() - 30 * 86_400_000))));
    const seen = new Set(recent.map((r) => r.p));
    const token = decrypt(acct.tokenEnc);
    const price = billingOn() ? priceOf("whatsapp") : 0;
    const out = { sent: 0, skipped: 0, failed: 0, broke: false };
    for (const l of leads) {
      const to = l.phone ? toE164(l.phone) : null;
      if (!to || !canHaveWhatsApp(to) || seen.has(to)) { out.skipped++; continue; }
      const ref = `wa:${l.id}:${Date.now()}`;
      if (price && !(await debit(ws, price, ref, `WhatsApp to ${l.name}`.slice(0, 80)))) { out.broke = true; break; }
      const params = [str(fd, "p1"), str(fd, "p2")].map((t) => fill(t, l.name, profile?.b ?? "")).filter(Boolean);
      try {
        const r = await sendTemplate({ phoneNumberId: acct.phoneNumberId, token, to, template: acct.templateName, lang: acct.templateLang, params });
        await db.insert(schema.whatsappMessages).values({ workspaceId: ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "sent", providerMessageId: r.id, costPaise: price });
        seen.add(to); out.sent++;
      } catch (e) {
        if (price) await credit(ws, price, "refund", `refund:${ref}`, "WhatsApp failed, refunded");
        await db.insert(schema.whatsappMessages).values({ workspaceId: ws, discoveredCompanyId: l.id, toPhone: to, templateName: acct.templateName, params, status: "failed", error: (e as Error).message.slice(0, 300) });
        out.failed++;
      }
    }
    await audit(ws, { type: "user", id: session.user.id }, "whatsapp.sent", null, { sent: out.sent, failed: out.failed, skipped: out.skipped });
    const parts = [`${out.sent} sent`, out.skipped ? `${out.skipped} skipped (no mobile number or already messaged in 30 days)` : "", out.failed ? `${out.failed} failed (refunded)` : ""].filter(Boolean).join(", ");
    if (out.broke) throw new Error(`Balance ran out. ${parts}. Add money and send the rest.`);
    return { msg: `${parts}.` };
  });
}
