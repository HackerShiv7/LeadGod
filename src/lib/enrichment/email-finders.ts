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
