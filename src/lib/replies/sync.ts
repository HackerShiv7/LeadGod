import { eq } from "drizzle-orm";
import { ImapFlow } from "imapflow";
import { db, schema } from "@/lib/db";
import { decryptJson } from "@/lib/core/crypto";
import { freshAccessToken, type OAuthCreds, type SmtpCreds } from "@/lib/sending/providers";
import { ingestInbound } from "./ingest";

type Account = typeof schema.emailAccounts.$inferSelect;

/** Pull new inbound mail for one mailbox and ingest it. Returns how many messages were examined. */
export async function syncAccount(acct: Account): Promise<number> {
  if (acct.provider === "dryrun" || !acct.credentialsEnc) return 0;
  const creds = decryptJson<SmtpCreds | OAuthCreds>(acct.credentialsEnc);
  let n = 0;
  try {
    if (acct.provider === "smtp" && creds.kind === "smtp" && creds.imap) n = await syncImap(acct, creds);
    else if (acct.provider === "gmail" && creds.kind === "oauth") n = await syncGmail(acct, creds);
    else if (acct.provider === "microsoft" && creds.kind === "oauth") n = await syncGraph(acct, creds);
    await db.update(schema.emailAccounts).set({ lastSyncAt: new Date(), lastError: null }).where(eq(schema.emailAccounts.id, acct.id));
  } catch (e) {
    await db.update(schema.emailAccounts).set({ lastError: `Reply sync: ${(e as Error).message}`.slice(0, 300) }).where(eq(schema.emailAccounts.id, acct.id));
  }
  return n;
}

async function syncImap(acct: Account, c: SmtpCreds): Promise<number> {
  const client = new ImapFlow({ host: c.imap!.host, port: c.imap!.port, secure: c.imap!.secure, auth: { user: c.user, pass: c.pass }, logger: false });
  await client.connect();
  let n = 0;
  try {
    const lock = await client.getMailboxLock("INBOX");
    try {
      const since = acct.lastSyncAt ?? new Date(Date.now() - 3 * 86_400_000);
      for await (const msg of client.fetch({ since }, { envelope: true, source: true, uid: true })) {
        const src = msg.source?.toString("utf8") ?? "";
        const header = (h: string) => src.match(new RegExp(`^${h}:\\s*(.+)$`, "im"))?.[1]?.trim() ?? null;
        const body = src.split(/\r?\n\r?\n/).slice(1).join("\n\n").replace(/=\r?\n/g, "").slice(0, 20_000);
        const from = msg.envelope?.from?.[0]?.address;
        if (!from || from.toLowerCase() === acct.email.toLowerCase()) continue;
        await ingestInbound(acct.workspaceId, { accountId: acct.id, from, subject: msg.envelope?.subject ?? "(no subject)", body, messageId: msg.envelope?.messageId ?? `imap:${acct.id}:${msg.uid}`, inReplyTo: msg.envelope?.inReplyTo ?? header("In-Reply-To"), references: header("References"), receivedAt: msg.envelope?.date ? new Date(msg.envelope.date) : new Date() });
        n++;
      }
    } finally { lock.release(); }
  } finally { await client.logout().catch(() => {}); }
  return n;
}

async function syncGmail(acct: Account, creds: OAuthCreds): Promise<number> {
  const token = await freshAccessToken(acct, creds);
  const auth = { authorization: `Bearer ${token}` };
  const q = `in:inbox newer_than:3d -from:${acct.email}`;
  const list = (await (await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages?q=${encodeURIComponent(q)}&maxResults=50`, { headers: auth })).json()) as { messages?: { id: string }[] };
  let n = 0;
  for (const { id } of list.messages ?? []) {
    const m = (await (await fetch(`https://gmail.googleapis.com/gmail/v1/users/me/messages/${id}?format=full`, { headers: auth })).json()) as { payload?: { headers?: { name: string; value: string }[]; body?: { data?: string }; parts?: { mimeType: string; body?: { data?: string } }[] }; internalDate?: string };
    const h = (k: string) => m.payload?.headers?.find((x) => x.name.toLowerCase() === k)?.value ?? null;
    const part = m.payload?.parts?.find((p) => p.mimeType === "text/plain")?.body?.data ?? m.payload?.body?.data ?? "";
    const from = h("from")?.match(/<([^>]+)>/)?.[1] ?? h("from") ?? "";
    await ingestInbound(acct.workspaceId, { accountId: acct.id, from, subject: h("subject") ?? "", body: Buffer.from(part, "base64url").toString("utf8"), messageId: h("message-id") ?? `gmail:${id}`, inReplyTo: h("in-reply-to"), references: h("references"), receivedAt: new Date(Number(m.internalDate ?? Date.now())) });
    n++;
  }
  return n;
}

async function syncGraph(acct: Account, creds: OAuthCreds): Promise<number> {
  const token = await freshAccessToken(acct, creds);
  const since = new Date(Date.now() - 3 * 86_400_000).toISOString();
  const res = await fetch(`https://graph.microsoft.com/v1.0/me/mailFolders/inbox/messages?$top=50&$filter=receivedDateTime ge ${since}&$select=subject,from,body,internetMessageId,receivedDateTime,internetMessageHeaders`, { headers: { authorization: `Bearer ${token}`, Prefer: 'outlook.body-content-type="text"' } });
  const j = (await res.json()) as { value?: { subject: string; from?: { emailAddress: { address: string } }; body: { content: string }; internetMessageId: string; receivedDateTime: string; internetMessageHeaders?: { name: string; value: string }[] }[] };
  let n = 0;
  for (const m of j.value ?? []) {
    const hd = (k: string) => m.internetMessageHeaders?.find((x) => x.name.toLowerCase() === k)?.value ?? null;
    if (!m.from?.emailAddress.address || m.from.emailAddress.address.toLowerCase() === acct.email.toLowerCase()) continue;
    await ingestInbound(acct.workspaceId, { accountId: acct.id, from: m.from.emailAddress.address, subject: m.subject, body: m.body.content, messageId: m.internetMessageId, inReplyTo: hd("in-reply-to"), references: hd("references"), receivedAt: new Date(m.receivedDateTime) });
    n++;
  }
  return n;
}
