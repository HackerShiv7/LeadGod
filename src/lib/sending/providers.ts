import nodemailer from "nodemailer";
import { env } from "@/lib/core/env";
import { decryptJson, encryptJson } from "@/lib/core/crypto";
import { db, schema } from "@/lib/db";
import { eq } from "drizzle-orm";

export type Outgoing = { from: string; fromName: string; to: string; subject: string; text: string; messageId: string; inReplyTo?: string | null; references?: string | null; unsubscribeUrl?: string; unsubscribeMailto?: string };
export type SendOutcome = { providerMessageId: string | null; simulated: boolean };

export type SmtpCreds = { kind: "smtp"; host: string; port: number; secure: boolean; user: string; pass: string; imap?: { host: string; port: number; secure: boolean } };
export type OAuthCreds = { kind: "oauth"; refreshToken: string; accessToken?: string; expiresAt?: number };
type Account = typeof schema.emailAccounts.$inferSelect;

export class PermanentSendError extends Error {}

const headersFor = (m: Outgoing) => ({
  "Message-ID": m.messageId,
  ...(m.inReplyTo ? { "In-Reply-To": m.inReplyTo, References: m.references ?? m.inReplyTo } : {}),
  ...(m.unsubscribeUrl ? { "List-Unsubscribe": `<${m.unsubscribeUrl}>${m.unsubscribeMailto ? `, <mailto:${m.unsubscribeMailto}?subject=unsubscribe>` : ""}`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : {}),
});

export async function sendViaAccount(acct: Account, m: Outgoing): Promise<SendOutcome> {
  if (acct.provider === "dryrun") return { providerMessageId: null, simulated: true };
  if (!acct.credentialsEnc) throw new PermanentSendError("Mailbox has no stored credentials");
  const creds = decryptJson<SmtpCreds | OAuthCreds>(acct.credentialsEnc);
  if (acct.provider === "smtp" && creds.kind === "smtp") {
    const t = nodemailer.createTransport({ host: creds.host, port: creds.port, secure: creds.secure, auth: { user: creds.user, pass: creds.pass }, connectionTimeout: 15_000 });
    try {
      const info = await t.sendMail({ from: { name: m.fromName, address: m.from }, to: m.to, subject: m.subject, text: m.text, headers: headersFor(m), messageId: m.messageId, inReplyTo: m.inReplyTo ?? undefined });
      return { providerMessageId: info.messageId ?? m.messageId, simulated: false };
    } catch (e) {
      const code = (e as { responseCode?: number }).responseCode ?? 0;
      if (code >= 500 && code < 600) throw new PermanentSendError(`SMTP rejected the message (${code}): ${(e as Error).message}`);
      throw e;
    }
  }
  if (creds.kind !== "oauth") throw new PermanentSendError("Credentials do not match the mailbox provider");
  const token = await freshAccessToken(acct, creds);
  const raw = rfc822(m);
  if (acct.provider === "gmail") {
    const res = await fetch("https://gmail.googleapis.com/gmail/v1/users/me/messages/send", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" }, body: JSON.stringify({ raw: Buffer.from(raw).toString("base64url") }), signal: AbortSignal.timeout(30_000) });
    if (!res.ok) { const t = await res.text(); if (res.status === 400 || res.status === 403) throw new PermanentSendError(`Gmail refused: ${t.slice(0, 200)}`); throw new Error(`Gmail ${res.status}: ${t.slice(0, 200)}`); }
    const j = (await res.json()) as { id: string };
    return { providerMessageId: j.id, simulated: false };
  }
  // Microsoft Graph: send MIME
  const res = await fetch("https://graph.microsoft.com/v1.0/me/sendMail", { method: "POST", headers: { authorization: `Bearer ${token}`, "content-type": "text/plain" }, body: Buffer.from(raw).toString("base64"), signal: AbortSignal.timeout(30_000) });
  if (!res.ok) { const t = await res.text(); if (res.status === 400 || res.status === 403) throw new PermanentSendError(`Microsoft refused: ${t.slice(0, 200)}`); throw new Error(`Graph ${res.status}: ${t.slice(0, 200)}`); }
  return { providerMessageId: m.messageId, simulated: false };
}

function rfc822(m: Outgoing) {
  const h = headersFor(m);
  const lines = [`From: "${m.fromName.replace(/"/g, "")}" <${m.from}>`, `To: ${m.to}`, `Subject: =?UTF-8?B?${Buffer.from(m.subject).toString("base64")}?=`, "MIME-Version: 1.0", "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", ...Object.entries(h).map(([k, v]) => `${k}: ${v}`)];
  return `${lines.join("\r\n")}\r\n\r\n${Buffer.from(m.text).toString("base64").replace(/(.{76})/g, "$1\r\n")}`;
}

const TOKEN_URL = { gmail: "https://oauth2.googleapis.com/token", microsoft: `https://login.microsoftonline.com/${env.MICROSOFT_TENANT}/oauth2/v2.0/token` } as const;

export async function freshAccessToken(acct: Account, creds: OAuthCreds): Promise<string> {
  if (creds.accessToken && creds.expiresAt && creds.expiresAt > Date.now() + 60_000) return creds.accessToken;
  const p = acct.provider as "gmail" | "microsoft";
  const [id, secret] = p === "gmail" ? [env.GOOGLE_CLIENT_ID, env.GOOGLE_CLIENT_SECRET] : [env.MICROSOFT_CLIENT_ID, env.MICROSOFT_CLIENT_SECRET];
  if (!id || !secret) throw new PermanentSendError(`${p} OAuth client is not configured`);
  const res = await fetch(TOKEN_URL[p], { method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" }, body: new URLSearchParams({ client_id: id, client_secret: secret, refresh_token: creds.refreshToken, grant_type: "refresh_token" }), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) {
    await db.update(schema.emailAccounts).set({ status: "error", lastError: `Token refresh failed (${res.status}). Reconnect the mailbox.` }).where(eq(schema.emailAccounts.id, acct.id));
    throw new PermanentSendError(`Token refresh failed (${res.status})`);
  }
  const j = (await res.json()) as { access_token: string; expires_in: number; refresh_token?: string };
  const next: OAuthCreds = { kind: "oauth", refreshToken: j.refresh_token ?? creds.refreshToken, accessToken: j.access_token, expiresAt: Date.now() + j.expires_in * 1000 };
  await db.update(schema.emailAccounts).set({ credentialsEnc: encryptJson(next) }).where(eq(schema.emailAccounts.id, acct.id));
  return j.access_token;
}

export async function testSmtp(c: SmtpCreds) {
  const t = nodemailer.createTransport({ host: c.host, port: c.port, secure: c.secure, auth: { user: c.user, pass: c.pass }, connectionTimeout: 12_000 });
  await t.verify();
}
