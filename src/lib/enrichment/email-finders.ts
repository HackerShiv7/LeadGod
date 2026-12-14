import { env, features } from "@/lib/core/env";
import { webSearch } from "@/lib/discovery/websearch";

export type FoundEmail = { email: string; provider: "hunter" | "anymailfinder" | "google"; confidence: number; status: "valid" | "risky"; sourceUrl?: string; note: string };
export type FinderPerson = { fullName: string; firstName: string; lastName: string; title: string; email: string; provider: "hunter"; confidence: number; status: "valid" | "risky" };

const EMAIL = /[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;
const get = async <T>(url: string, init: RequestInit = {}): Promise<T | null> => {
  try { const r = await fetch(url, { ...init, signal: AbortSignal.timeout(25_000) }); return r.ok ? ((await r.json()) as T) : null; } catch { return null; }
};

/** Hunter.io Email Finder: one named person at a domain. */
async function hunterFind(domain: string, first: string, last: string): Promise<FoundEmail | null> {
  if (!env.HUNTER_API_KEY || !first) return null;
  const j = await get<{ data?: { email?: string | null; score?: number; verification?: { status?: string } } }>(
    `https://api.hunter.io/v2/email-finder?${new URLSearchParams({ domain, first_name: first, last_name: last, api_key: env.HUNTER_API_KEY })}`);
  const d = j?.data;
  if (!d?.email) return null;
  const v = d.verification?.status;
  return { email: d.email.toLowerCase(), provider: "hunter", confidence: (d.score ?? 50) / 100, status: v === "valid" ? "valid" : "risky", note: `Hunter.io email finder (score ${d.score ?? "n/a"}, ${v ?? "unverified"})` };
}

/** Anymailfinder "find person email". Their docs show the key sent as-is; some accounts need a Bearer prefix, so retry once. */
async function anymailFind(domain: string, first: string, last: string): Promise<FoundEmail | null> {
  if (!env.ANYMAILFINDER_API_KEY || !first) return null;
  for (const auth of [env.ANYMAILFINDER_API_KEY, `Bearer ${env.ANYMAILFINDER_API_KEY}`]) {
    try {
      const r = await fetch("https://api.anymailfinder.com/v5.1/find-email/person", {
        method: "POST", headers: { "content-type": "application/json", authorization: auth },
        body: JSON.stringify({ domain, full_name: `${first} ${last}`.trim() }), signal: AbortSignal.timeout(180_000),
      });
      if (r.status === 401 || r.status === 403) continue;
      if (!r.ok) return null;
      const j = (await r.json()) as { email?: string | null; email_status?: string };
      if (!j.email) return null;
      return { email: j.email.toLowerCase(), provider: "anymailfinder", confidence: j.email_status === "valid" ? 0.95 : 0.6, status: j.email_status === "valid" ? "valid" : "risky", note: `Anymailfinder (${j.email_status ?? "unknown"})` };
    } catch { return null; }
  }
  return null;
}

/** Google: addresses at this domain that appear in search results next to the person's name. Snippets only, nothing is scraped. */
async function googleFind(domain: string, fullName: string): Promise<FoundEmail | null> {
  if (!features.webSearch() || !fullName) return null;
  try {
    const hits = await webSearch(`"${fullName}" "@${domain}"`, { num: 10 });
    for (const h of hits) {
      const text = `${h.title} ${h.snippet}`;
      const m = (text.match(EMAIL) ?? []).map((e) => e.toLowerCase()).find((e) => e.endsWith(`@${domain}`));
      if (m) return { email: m, provider: "google", confidence: 0.7, status: "risky", sourceUrl: h.url, note: `Seen in a Google result (${new URL(h.url).hostname})` };
    }
  } catch { /* search outage: skip this source */ }
  return null;
}

/**
 * The order is cheapest and most honest first. The company's own website is checked by the caller before this runs.
 * Finders that confirm a mailbox mark it "valid"; anything seen only in search results stays "risky" until verified.
 */
export async function findEmail(opts: { domain: string; firstName: string; lastName: string; fullName: string }): Promise<FoundEmail | null> {
  const { domain, firstName, lastName, fullName } = opts;
  if (!domain || !firstName) return null;
  return (await hunterFind(domain, firstName, lastName)) ?? (await anymailFind(domain, firstName, lastName)) ?? (await googleFind(domain, fullName));
}

/** Hunter.io Domain Search: named people with job titles at a company, when its own site names nobody. */
export async function findPeopleAtDomain(domain: string, limit = 2): Promise<FinderPerson[]> {
  if (!env.HUNTER_API_KEY || !domain) return [];
  const j = await get<{ data?: { emails?: { value: string; type?: string; confidence?: number; first_name?: string | null; last_name?: string | null; position?: string | null; seniority?: string | null; verification?: { status?: string } }[] } }>(
    `https://api.hunter.io/v2/domain-search?${new URLSearchParams({ domain, type: "personal", limit: "10", seniority: "senior,executive", api_key: env.HUNTER_API_KEY })}`);
  return (j?.data?.emails ?? []).filter((e) => e.first_name && e.last_name && e.position).slice(0, limit).map((e) => ({
    fullName: `${e.first_name} ${e.last_name}`, firstName: e.first_name!, lastName: e.last_name!, title: e.position!.slice(0, 60), email: e.value.toLowerCase(),
    provider: "hunter" as const, confidence: (e.confidence ?? 50) / 100, status: e.verification?.status === "valid" ? "valid" as const : "risky" as const,
  }));
}

/**
 * LinkedIn: the profile link and headline for a person, found through a Google search. LinkedIn itself is never fetched
 * or scraped (its terms forbid it), and it publishes no emails, so this only confirms who someone is.
 */
export async function findLinkedIn(fullName: string, company: string): Promise<{ url: string; headline: string } | null> {
  if (!features.webSearch() || !fullName) return null;
  try {
    const hits = await webSearch(`site:linkedin.com/in "${fullName}" "${company}"`, { num: 3 });
    const h = hits.find((x) => /linkedin\.com\/in\//i.test(x.url));
    return h ? { url: h.url.split("?")[0], headline: h.title.replace(/\s*\|\s*LinkedIn.*$/i, "").slice(0, 160) } : null;
  } catch { return null; }
}

/** Plain-text and obfuscated addresses ("name [at] domain.com") on the company's own pages. */
export function emailsInText(text: string, domain: string): string[] {
  const t = text.replace(/\s*[\[(]\s*at\s*[\])]\s*/gi, "@").replace(/\s*[\[(]\s*dot\s*[\])]\s*/gi, ".");
  return [...new Set((t.match(EMAIL) ?? []).map((e) => e.toLowerCase()).filter((e) => e.endsWith(`@${domain}`) && !/\.(png|jpe?g|gif|svg|webp)$/.test(e)))];
}
