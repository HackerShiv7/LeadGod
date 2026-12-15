import * as cheerio from "cheerio";
import { env, features } from "@/lib/core/env";
import { webSearch } from "@/lib/discovery/websearch";
import { toE164, canHaveWhatsApp } from "@/lib/whatsapp/phone";

/**
 * Extra places to look for a company's contact details, in the order they are tried:
 *  1. the company's own website (phones here, emails in email-finders)
 *  2. public databases (Wikidata)
 *  3. Google results for LinkedIn profiles (titles only; LinkedIn itself is never opened or scraped)
 *  4. Google results for the company's social posts and ads (snippets only; the social sites themselves are never scraped)
 * Everything found is tied to the page it came from, and anything not published on the company's own site stays unconfirmed.
 */

const PLATFORM_HOST = /(facebook|instagram|twitter|x|youtube|linkedin|pinterest|tiktok|wa|whatsapp|t)\.(com|me|co)$/i;
const DIRECTORY = /(justdial|indiamart|sulekha|yellowpages|tradeindia|yelp|tripadvisor|mapquest|facebook|instagram|linkedin|twitter|x\.com|youtube|wikipedia|glassdoor|naukri|shiksha|collegedunia|careers360|getmyuni|zaubacorp|tofler|crunchbase|bing|google|maps\.)/i;
const EMAIL = /[a-z0-9._%+'-]+(?:\s?[\[(]\s?at\s?[\])]\s?|@)[a-z0-9-]+(?:\s?[\[(]\s?dot\s?[\])]\s?|\.)[a-z0-9.-]*[a-z]{2,}/gi;

const cleanEmail = (raw: string) => raw.toLowerCase().replace(/\s*[\[(]\s*at\s*[\])]\s*/g, "@").replace(/\s*[\[(]\s*dot\s*[\])]\s*/g, ".").replace(/\s+/g, "").replace(/[.,;:]+$/, "");

/** Phone numbers on a page: tel: links first, then numbers written next to words like call, phone, mobile, WhatsApp. Mobiles come first. */
export function phonesInHtml(html: string): string[] {
  const $ = cheerio.load(html);
  const found = new Set<string>();
  $('a[href^="tel:"], a[href*="wa.me/"], a[href*="api.whatsapp.com"]').each((_, a) => {
    const h = decodeURIComponent($(a).attr("href") ?? "");
    const raw = h.startsWith("tel:") ? h.slice(4) : (h.match(/(?:wa\.me\/|phone=)(\+?\d+)/)?.[1] ?? "");
    const e = toE164(raw);
    if (e) found.add(e);
  });
  const text = $("body").text().replace(/\s+/g, " ");
  for (const m of text.matchAll(/(?:phone|call|tel|mobile|mob|whatsapp|contact|ph)[^0-9+]{0,12}((?:\+?91[\s-]?)?(?:0?\d{2,5}[\s-]?\d{3,5}[\s-]?\d{3,5}))/gi)) {
    const e = toE164(m[1]);
    if (e) found.add(e);
  }
  return [...found].sort((a, b) => Number(canHaveWhatsApp(b)) - Number(canHaveWhatsApp(a))).slice(0, 4);
}

/** The company's own website, found through Google results when a listing has none. Directories and social pages are not accepted. */
export async function findWebsite(name: string, place: string | null): Promise<string | null> {
  if (!features.webSearch()) return null;
  try {
    const hits = await webSearch(`${name} ${place ?? ""} official website`.trim(), { num: 6 });
    const words = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    for (const h of hits) {
      let host: string;
      try { host = new URL(h.url).hostname.replace(/^www\./, ""); } catch { continue; }
      if (DIRECTORY.test(host) || PLATFORM_HOST.test(host)) continue;
      const hay = `${host} ${h.title}`.toLowerCase();
      if (words.length && !words.some((w) => hay.includes(w))) continue;
      return `https://${new URL(h.url).hostname}`;
    }
  } catch { /* no key or a busy search service */ }
  return null;
}

export type SocialFinds = { emails: { email: string; url: string }[]; phones: { phone: string; url: string }[] };

/** Looks through Google result snippets of the company's public social posts and ads for a published email or phone number. */
export async function socialContacts(name: string, place: string | null): Promise<SocialFinds> {
  const out: SocialFinds = { emails: [], phones: [] };
  if (!features.webSearch()) return out;
  try {
    const hits = await webSearch(`"${name}" ${place ?? ""} (email OR contact OR whatsapp OR call) (site:facebook.com OR site:instagram.com OR site:x.com OR site:youtube.com)`.replace(/\s+/g, " "), { num: 8 });
    const nameWords = name.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    for (const h of hits) {
      const text = `${h.title} ${h.snippet}`;
      // Only posts that are clearly about this organisation count.
      if (nameWords.length && !nameWords.some((w) => text.toLowerCase().includes(w))) continue;
      for (const m of text.match(EMAIL) ?? []) {
        const e = cleanEmail(m);
        if (/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/.test(e) && !PLATFORM_HOST.test(e.split("@")[1])) out.emails.push({ email: e, url: h.url });
      }
      for (const m of text.matchAll(/(\+?91[\s-]?[6-9]\d{4}[\s-]?\d{5}|\b[6-9]\d{9}\b)/g)) {
        const p = toE164(m[1]);
        if (p) out.phones.push({ phone: p, url: h.url });
      }
    }
  } catch { /* search unavailable */ }
  const seenE = new Set<string>(), seenP = new Set<string>();
  out.emails = out.emails.filter((x) => !seenE.has(x.email) && seenE.add(x.email)).slice(0, 3);
  out.phones = out.phones.filter((x) => !seenP.has(x.phone) && seenP.add(x.phone)).slice(0, 3);
  return out;
}

export type LinkedInPerson = { fullName: string; title: string; url: string };
const GOOD_TITLE = /(principal|director|dean|registrar|head|hod|chairman|chairperson|ceo|founder|owner|president|manager|placement|training|admission|coordinator|professor|vice)/i;

/** People whose public LinkedIn result says they work at this organisation. Only the Google result title is read: "Name - Title - Organisation | LinkedIn". */
export async function linkedinPeople(orgName: string, place: string | null): Promise<LinkedInPerson[]> {
  if (!features.webSearch()) return [];
  const out: LinkedInPerson[] = [];
  try {
    const hits = await webSearch(`site:linkedin.com/in "${orgName}" ${place ?? ""} (principal OR director OR head OR placement OR manager OR founder)`.replace(/\s+/g, " "), { num: 8 });
    const orgWords = orgName.toLowerCase().split(/[^a-z0-9]+/).filter((w) => w.length > 3);
    for (const h of hits) {
      if (!/linkedin\.com\/in\//i.test(h.url)) continue;
      const parts = h.title.replace(/\s*\|\s*LinkedIn.*$/i, "").split(/\s+[-–—]\s+/).map((x) => x.trim());
      if (parts.length < 2) continue;
      const [fullName, title, ...rest] = parts;
      if (!/^[A-Z][\p{L}.'-]+(\s+[A-Z][\p{L}.'-]+){1,3}$/u.test(fullName) || !GOOD_TITLE.test(title)) continue;
      const hay = `${title} ${rest.join(" ")} ${h.snippet}`.toLowerCase();
      if (orgWords.length && !orgWords.some((w) => hay.includes(w))) continue;
      out.push({ fullName, title: title.slice(0, 60), url: h.url.split("?")[0] });
    }
  } catch { /* search unavailable */ }
  return out.slice(0, 2);
}

export type PublicDbContact = { website?: string; email?: string; phone?: string; url: string };

/** Wikidata (CC0): official website, email and phone for institutions that have an entry. The entry's name must match closely. */
export async function wikidataContact(name: string): Promise<PublicDbContact | null> {
  if (env.DEMO_MODE === "on") return null;
  const norm = (s: string) => s.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim();
  try {
    const headers = { "user-agent": env.HTTP_USER_AGENT };
    const s = (await (await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbsearchentities", search: name, language: "en", format: "json", limit: "3", origin: "*" })}`, { headers, signal: AbortSignal.timeout(10_000) })).json()) as { search?: { id: string; label?: string }[] };
    const hit = s.search?.find((x) => x.label && norm(x.label) === norm(name));
    if (!hit) return null;
    const e = (await (await fetch(`https://www.wikidata.org/w/api.php?${new URLSearchParams({ action: "wbgetentities", ids: hit.id, props: "claims", format: "json", origin: "*" })}`, { headers, signal: AbortSignal.timeout(10_000) })).json()) as { entities?: Record<string, { claims?: Record<string, { mainsnak?: { datavalue?: { value?: unknown } } }[]> }> };
    const c = e.entities?.[hit.id]?.claims ?? {};
    const val = (p: string) => { const v = c[p]?.[0]?.mainsnak?.datavalue?.value; return typeof v === "string" ? v : undefined; };
    const email = val("P968")?.replace(/^mailto:/i, "").toLowerCase();
    const phoneRaw = val("P1329")?.replace(/^tel:/i, "");
    const phone = phoneRaw ? toE164(phoneRaw) ?? undefined : undefined;
    const website = val("P856");
    if (!email && !phone && !website) return null;
    return { email, phone: phone ? `+${phone}` : undefined, website, url: `https://www.wikidata.org/wiki/${hit.id}` };
  } catch { return null; }
}
