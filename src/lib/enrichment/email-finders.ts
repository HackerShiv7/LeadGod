import { features } from "@/lib/core/env";
import { webSearch } from "@/lib/discovery/websearch";

export type FoundEmail = { email: string; provider: "google"; confidence: number; status: "valid" | "risky"; sourceUrl?: string; note: string };

const EMAIL = /[a-z0-9._%+'-]+@[a-z0-9-]+(?:\.[a-z0-9-]+)*\.[a-z]{2,}/gi;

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

/** After the company's own website (checked by the caller): Google results. Anything found this way stays RISKY until verified. */
export async function findEmail(opts: { domain: string; firstName: string; lastName: string; fullName: string }): Promise<FoundEmail | null> {
  if (!opts.domain || !opts.firstName) return null;
  return googleFind(opts.domain, opts.fullName);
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

// ───────── Addresses the organisation itself publishes (any department) ─────────

const NOT_A_CONTACT_LOCAL = /^(no-?reply|do-?not-?reply|donotreply|webmaster|postmaster|abuse|privacy|spam|unsubscribe|mailer-daemon|root|name|yourname|your-?email|user(name)?|email|example|test|sample|john\.?doe|abc|xyz)$/i;
const NOT_A_CONTACT_HOST = /(^|\.)(sentry(-next)?\.(io|wixpress\.com)|wixpress\.com|wix\.com|example\.(com|org)|domain\.com|yourdomain\.com|email\.com|godaddy\.com|wordpress\.(com|org)|squarespace\.com|shopify\.com|cloudflare\.com|google\.com|gstatic\.com|w3\.org|schema\.org|jquery\.com|gravatar\.com|facebook\.com|twitter\.com|instagram\.com)$/i;
const AUTHORITY = /(principal|director|dean|registrar|chairman|chairperson|chancellor|vice.?chancellor|\bvc\b|ceo|\bmd\b|founder|president|head|hod|controller|secretary|correspondent|trustee|management|admin(istration)?)/i;
const DEPARTMENT = /(admission|placement|\btpo\b|training|career|academic|exam|\bhr\b|purchase|procurement|accounts?|principal|enquir|inquir|outreach|relations|coordinator|cell)/i;
const GENERIC = /^(info|contact|hello|hi|office|mail|enquiries|inquiries|reception|support|sales|team|help|service)$/i;

export type OrgInbox = { email: string; title: string; seniority: "director" | "manager" | "other"; fitScore: number; why: string };

/** Ranks addresses the company published on its own site. Any department counts, because the aim is a reachable person or office with the authority to decide, not only a named executive. */
export function rankOrgEmails(emails: string[], domain: string): OrgInbox[] {
  const out: OrgInbox[] = [];
  for (const raw of new Set(emails.map((e) => e.toLowerCase().trim()))) {
    const m = /^([a-z0-9._%+'-]+)@([a-z0-9.-]+\.[a-z]{2,})$/.exec(raw);
    if (!m) continue;
    const [, local, host] = m;
    if (/\.(png|jpe?g|gif|svg|webp|css|js)$/.test(host) || NOT_A_CONTACT_LOCAL.test(local) || NOT_A_CONTACT_HOST.test(host)) continue;
    const own = host === domain || host.endsWith(`.${domain}`) || domain.endsWith(`.${host}`);
    const authority = AUTHORITY.test(local), dept = DEPARTMENT.test(local), generic = GENERIC.test(local);
    const label = local.replace(/[._-]+/g, " ");
    if (authority) out.push({ email: raw, title: `${label} (published inbox)`, seniority: "director", fitScore: own ? 8 : 6, why: `Published on the organisation's own website; "${local}" points to someone with authority to decide.` });
    else if (dept) out.push({ email: raw, title: `${label} (published inbox)`, seniority: "manager", fitScore: own ? 7 : 6, why: `Published on the organisation's own website; "${local}" is a department that can act on or pass on a request.` });
    else if (generic) out.push({ email: raw, title: "Main inbox (published)", seniority: "other", fitScore: own ? 6 : 5, why: "Main contact address published on the organisation's own website." });
    else out.push({ email: raw, title: "Published contact", seniority: "other", fitScore: own ? 6 : 5, why: "Address published on the organisation's own website." });
  }
  return out.sort((a, b) => b.fitScore - a.fitScore || (a.email.split("@")[1] === b.email.split("@")[1] ? 0 : 0));
}
