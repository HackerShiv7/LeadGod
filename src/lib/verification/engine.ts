import dns from "node:dns/promises";
import { env } from "@/lib/core/env";

export type VerifyStatus = "VERIFIED" | "RISKY" | "GUESS" | "INVALID";
export type VerifyResult = {
  email: string; status: VerifyStatus; deliverable: boolean; mxHost: string | null; mxProvider: string | null;
  pattern: string | null; method: string; provider: string; catchAll: boolean | null; details: Record<string, unknown>;
};

const SYNTAX = /^[a-z0-9._%+'-]{1,64}@[a-z0-9-]+(\.[a-z0-9-]+)*\.[a-z]{2,}$/i;
const ROLE = /^(info|contact|hello|hi|office|admin|sales|support|team|enquiries|inquiries|reception|appointments|booking|bookings|mail|service|billing|accounts|help|noreply|no-reply)$/i;
const DISPOSABLE = new Set(["mailinator.com", "10minutemail.com", "guerrillamail.com", "tempmail.com", "yopmail.com", "trashmail.com", "sharklasers.com", "getnada.com"]);

export const PATTERNS = ["first.last", "first", "flast", "firstl", "first_last", "last", "f.last"] as const;
export type Pattern = (typeof PATTERNS)[number];

const clean = (s: string) => s.toLowerCase().normalize("NFD").replace(/[̀-ͯ]/g, "").replace(/[^a-z]/g, "");

export function applyPattern(p: Pattern, first: string, last: string, domain: string) {
  const f = clean(first), l = clean(last);
  if (!f) return null;
  const local = { "first.last": l && `${f}.${l}`, first: f, flast: l && `${f[0]}${l}`, firstl: l && `${f}${l[0]}`, first_last: l && `${f}_${l}`, last: l, "f.last": l && `${f[0]}.${l}` }[p];
  return local ? `${local}@${domain}` : null;
}

/** Work out which pattern a published staff address follows, if any. */
export function inferPattern(email: string, first: string, last: string): Pattern | null {
  const [local, domain] = email.toLowerCase().split("@");
  if (!domain) return null;
  for (const p of PATTERNS) if (applyPattern(p, first, last, domain)?.split("@")[0] === local) return p;
  return null;
}

export function mxProviderOf(host: string | null) {
  if (!host) return null;
  if (/google|gmail|googlemail/i.test(host)) return "Google Workspace";
  if (/outlook|protection\.outlook|microsoft/i.test(host)) return "Microsoft 365";
  if (/zoho/i.test(host)) return "Zoho";
  if (/secureserver|godaddy/i.test(host)) return "GoDaddy";
  if (/mimecast|proofpoint|barracuda/i.test(host)) return "Security gateway";
  return null;
}

export async function lookupMx(domain: string): Promise<{ host: string | null; hasMail: boolean; error?: string }> {
  try {
    const mx = (await dns.resolveMx(domain)).sort((a, b) => a.priority - b.priority);
    if (mx.length) return { host: mx[0].exchange, hasMail: mx[0].exchange !== "" && mx[0].exchange !== "." };
  } catch (e) {
    const code = (e as NodeJS.ErrnoException).code;
    if (code !== "ENODATA" && code !== "ENOTFOUND") return { host: null, hasMail: false, error: String(code ?? e) };
  }
  try {
    const a = await dns.resolve4(domain);
    return { host: a.length ? domain : null, hasMail: a.length > 0 }; // implicit MX fallback per RFC 5321
  } catch {
    return { host: null, hasMail: false };
  }
}

/** The last time a verification provider refused us (for example a wrong key), so the Email verification page can say so. */
let providerProblem: { provider: string; message: string; at: number } | null = null;
export const verificationProviderProblem = () => (providerProblem && Date.now() - providerProblem.at < 6 * 3600_000 ? providerProblem : null);
const refused = async (provider: string, r: Response) => {
  const body = (await r.text().catch(() => "")).slice(0, 120).replace(/\s+/g, " ");
  providerProblem = { provider, message: `HTTP ${r.status} ${body}`.trim(), at: Date.now() };
  console.warn(`[verify] ${provider} refused the request: ${providerProblem.message}`);
};

async function externalVerify(email: string): Promise<{ provider: string; status: VerifyStatus; raw: string } | null> {
  try {
    if (env.ZEROBOUNCE_API_KEY) {
      const r = await fetch(`https://api.zerobounce.net/v2/validate?${new URLSearchParams({ api_key: env.ZEROBOUNCE_API_KEY, email })}`, { signal: AbortSignal.timeout(25_000) });
      if (r.ok) {
        const j = (await r.json()) as { status?: string };
        const s = j.status ?? "unknown";
        providerProblem = null;
        return { provider: "zerobounce", raw: s, status: s === "valid" ? "VERIFIED" : s === "invalid" || s === "spamtrap" || s === "abuse" || s === "do_not_mail" ? "INVALID" : "RISKY" };
      }
      await refused("ZeroBounce", r);
    }
    if (env.REOON_API_KEY) {
      const r = await fetch(`https://emailverifier.reoon.com/api/v1/verify?${new URLSearchParams({ email, key: env.REOON_API_KEY, mode: "quick" })}`, { signal: AbortSignal.timeout(25_000) });
      if (r.ok) {
        const j = (await r.json()) as { status?: string };
        const s = j.status ?? "unknown";
        providerProblem = null;
        return { provider: "reoon", raw: s, status: s === "safe" || s === "valid" ? "VERIFIED" : s === "invalid" || s === "disabled" ? "INVALID" : "RISKY" };
      }
      await refused("Reoon", r);
    }
  } catch { /* provider outage: fall back to local checks */ }
  return null;
}

/**
 * Status meaning (documented in docs/PLAN.md):
 *  VERIFIED  syntax + MX ok, and either confirmed by a provider or published by the company itself
 *  RISKY     deliverable-looking but role account / provider doubt
 *  GUESS     pattern-generated, MX ok, unconfirmed
 *  INVALID   bad syntax, disposable, no mail host, or provider says undeliverable
 * Only VERIFIED is sendable by default.
 */
export async function verifyEmail(email: string, ctx: { publishedOnSite?: boolean; guessed?: boolean; pattern?: string | null; finder?: { provider: string; status: "valid" | "risky" } } = {}): Promise<VerifyResult> {
  const e = email.trim().toLowerCase();
  const base = { email: e, mxHost: null as string | null, mxProvider: null as string | null, pattern: ctx.pattern ?? null, catchAll: null as boolean | null };
  if (!SYNTAX.test(e)) return { ...base, status: "INVALID", deliverable: false, method: "syntax", provider: "local", details: { reason: "Invalid address syntax" } };
  const [local, domain] = e.split("@");
  if (DISPOSABLE.has(domain)) return { ...base, status: "INVALID", deliverable: false, method: "disposable", provider: "local", details: { reason: "Disposable email domain" } };

  const mx = await lookupMx(domain);
  if (!mx.hasMail) return { ...base, status: "INVALID", deliverable: false, method: "mx", provider: "local", details: { reason: mx.error ? `DNS lookup failed (${mx.error})` : "Domain has no mail server" } };
  const common = { ...base, mxHost: mx.host, mxProvider: mxProviderOf(mx.host) };

  const ext = await externalVerify(e);
  if (ext) return { ...common, status: ext.status, deliverable: ext.status === "VERIFIED", method: "provider", provider: ext.provider, details: { providerStatus: ext.raw } };

  // A finder that confirmed the mailbox itself would count as a provider confirmation. Addresses seen only in Google results stay RISKY.
  if (ctx.finder) return { ...common, status: ctx.finder.status === "valid" ? "VERIFIED" : "RISKY", deliverable: ctx.finder.status === "valid", method: "finder", provider: ctx.finder.provider, details: { reason: ctx.finder.status === "valid" ? `${ctx.finder.provider} confirmed this mailbox; MX valid.` : `${ctx.finder.provider} found this address but could not confirm the mailbox.`, mx: mx.host } };
  if (ROLE.test(local)) return { ...common, status: ctx.publishedOnSite ? "VERIFIED" : "RISKY", deliverable: Boolean(ctx.publishedOnSite), method: "mx+role", provider: "local", details: { reason: ctx.publishedOnSite ? "Role address published on the company's own site; MX valid" : "Role address (shared inbox) not confirmed", mx: mx.host } };
  if (ctx.publishedOnSite && !ctx.guessed) return { ...common, status: "VERIFIED", deliverable: true, method: "mx+published", provider: "local", details: { reason: "Published on the company's own website; MX valid. Mailbox not probed.", mx: mx.host } };
  return { ...common, status: "GUESS", deliverable: false, method: "mx+pattern", provider: "local", details: { reason: "Pattern-based guess; MX valid but the mailbox is unconfirmed. Add a verification provider key to confirm.", mx: mx.host } };
}

export const SENDABLE: VerifyStatus[] = ["VERIFIED"];
