import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/core/env";

export type GateInput = {
  to: string;
  emailStatus: string;
  isDemoContact: boolean;
  mailboxProvider: "gmail" | "microsoft" | "smtp" | "dryrun";
  suppressed: boolean;
  campaignAllowsRisky: boolean;
  subject: string;
  body: string;
  postalAddress: string;
  campaignStatus: string;
  leadStatus: string;
  companyEnabled: boolean;
};

const MERGE_LEFTOVER = /\{\{|\}\}|\[(first ?name|name|company)\]|\{first_?name\}|%\w+%/i;
const LINK = /https?:\/\/[^\s)]+/gi;

/**
 * Deterministic pre-send gate. Runs when a campaign is reviewed AND again at the
 * moment of sending (state can change in between). Any reason blocks the send.
 */
export function preSendGate(i: GateInput): { ok: boolean; reasons: string[] } {
  const r: string[] = [];
  if (!i.companyEnabled) r.push("Company master switch is off");
  if (!["active", "approved", "scheduled"].includes(i.campaignStatus)) r.push(`Campaign is ${i.campaignStatus}, not approved or active`);
  if (!["approved", "active"].includes(i.leadStatus)) r.push(`Lead is ${i.leadStatus}`);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(i.to)) r.push("Recipient address is malformed");
  if (i.suppressed) r.push("Recipient is suppressed or unsubscribed");
  if (i.emailStatus === "INVALID") r.push("Email is INVALID");
  else if (i.emailStatus === "UNKNOWN") r.push("Email has not been checked: only checked addresses can be sent to");
  // Without a paid checker most addresses are RISKY or GUESS. They are sent to only when this campaign explicitly opts in.
  else if ((i.emailStatus === "RISKY" || i.emailStatus === "GUESS") && !i.campaignAllowsRisky) r.push(`Email is ${i.emailStatus} and this campaign does not allow unconfirmed addresses`);
  if (i.isDemoContact && i.mailboxProvider !== "dryrun") r.push("Demo contacts can only be used with the dry-run mailbox");
  if (!i.isDemoContact && i.mailboxProvider === "dryrun") { /* allowed: rehearsal with real contact, nothing is delivered */ }
  if (!i.subject.trim()) r.push("Subject is empty");
  if (!i.body.trim()) r.push("Body is empty");
  if (MERGE_LEFTOVER.test(i.subject + i.body)) r.push("Unfilled merge tag found");
  if ((i.body.match(LINK) ?? []).length > 2) r.push("More than 2 links in the body");
  if (/<[a-z][\s\S]*>/i.test(i.body)) r.push("Body must be plain text (HTML found)");
  if (!i.postalAddress.trim()) r.push("Company postal address is missing (required in the footer)");
  return { ok: r.length === 0, reasons: r };
}

/** Signed one-click unsubscribe token (no DB lookup needed). */
export function unsubToken(workspaceId: string, email: string) {
  const payload = Buffer.from(JSON.stringify({ w: workspaceId, e: email.toLowerCase() })).toString("base64url");
  const mac = createHmac("sha256", env.SESSION_SECRET).update(`unsub:${payload}`).digest("base64url");
  return `${payload}.${mac}`;
}
export function readUnsubToken(token: string): { w: string; e: string } | null {
  const [payload, mac] = token.split(".");
  if (!payload || !mac) return null;
  const expected = createHmac("sha256", env.SESSION_SECRET).update(`unsub:${payload}`).digest("base64url");
  const a = Buffer.from(mac), b = Buffer.from(expected);
  if (a.length !== b.length || !timingSafeEqual(a, b)) return null;
  try { return JSON.parse(Buffer.from(payload, "base64url").toString()); } catch { return null; }
}
export const unsubUrl = (w: string, email: string) => `${env.APP_URL}/u/${unsubToken(w, email)}`;

export function withFooter(body: string, o: { postalAddress: string; unsubscribeUrl: string; senderCompany: string }) {
  return `${body.trim()}\n\n--\n${o.senderCompany}\n${o.postalAddress.trim()}\nDon't want these emails? Unsubscribe: ${o.unsubscribeUrl}`;
}
