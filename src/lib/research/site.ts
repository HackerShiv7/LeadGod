import * as cheerio from "cheerio";
import { fetchPage } from "@/lib/core/safe-fetch";
import { domainOf, normalizeUrl } from "@/lib/utils";

/**
 * Everything we can learn from a company's own public pages, without being asked anything:
 * description, keywords, contact details, social profiles, structured data and where the company is.
 * Only public pages, through the SSRF-guarded fetcher.
 */
export type LocationGuess = { place: string; basis: string };
export type SiteRead = {
  website: string; domain: string; ok: boolean; note?: string;
  name: string; title: string; description: string; headings: string[]; text: string; pages: string[];
  keywords: string[]; emails: string[]; phones: string[]; socials: string[]; location: LocationGuess | null;
};

const PAGE_HINT = /about|product|service|solution|platform|pricing|industr|customers|who-we|contact|locations?\b/i;

// ───────── location ─────────
const US_ADDR = /\b([A-Z][A-Za-z.'-]+(?: [A-Z][A-Za-z.'-]+){0,2}),\s*([A-Z]{2})\s+\d{5}(?:-\d{4})?\b/;
const INTL_ADDR = /\b([A-Z][A-Za-z.'-]+(?: [A-Z][A-Za-z.'-]+){0,2}),\s*([A-Z][A-Za-z]+(?: [A-Z][A-Za-z]+)?)\s*[-–,]?\s*\d{5,6}\b/;
const tidy = (s: string) => (s === s.toUpperCase() && s.length > 3 ? s.toLowerCase().replace(/\b\w/g, (c) => c.toUpperCase()) : s);
export const placeFromText = (t: string) => {
  const m = t.match(US_ADDR) ?? t.match(INTL_ADDR);
  return m ? `${tidy(m[1])}, ${m[2].length === 2 ? m[2] : tidy(m[2])}` : "";
};
// A title like "Tally Software in Coimbatore" names the city without giving a formatted address.
const IN_CITIES = /\b(Coimbatore|Chennai|Bengaluru|Bangalore|Mumbai|Delhi|Gurugram|Gurgaon|Noida|Hyderabad|Pune|Kolkata|Ahmedabad|Surat|Jaipur|Lucknow|Kochi|Cochin|Madurai|Tiruchirappalli|Trichy|Salem|Tiruppur|Erode|Mysuru|Mysore|Mangaluru|Mangalore|Visakhapatnam|Vijayawada|Indore|Bhopal|Nagpur|Nashik|Vadodara|Rajkot|Chandigarh|Ludhiana|Kanpur|Patna|Bhubaneswar|Guwahati|Thiruvananthapuram|Trivandrum|Kozhikode|Thrissur|Puducherry|Pondicherry|Vellore|Hosur)\b/i;
export const cityInHeadline = (t: string) => { const m = t.match(IN_CITIES); return m ? `${tidy(m[1])}, India` : ""; };
// Country-code domains give a country, not a city; OpenStreetMap needs a city, so we use the largest one.
const TLD: Record<string, [string, string]> = {
  uk: ["United Kingdom", "London"], in: ["India", "Bengaluru"], de: ["Germany", "Berlin"], fr: ["France", "Paris"], au: ["Australia", "Sydney"],
  ca: ["Canada", "Toronto"], nl: ["Netherlands", "Amsterdam"], es: ["Spain", "Madrid"], it: ["Italy", "Milan"], ie: ["Ireland", "Dublin"],
  nz: ["New Zealand", "Auckland"], sg: ["Singapore", "Singapore"], za: ["South Africa", "Johannesburg"], br: ["Brazil", "São Paulo"], mx: ["Mexico", "Mexico City"],
  ae: ["United Arab Emirates", "Dubai"], se: ["Sweden", "Stockholm"], no: ["Norway", "Oslo"], dk: ["Denmark", "Copenhagen"], ch: ["Switzerland", "Zurich"],
  be: ["Belgium", "Brussels"], pl: ["Poland", "Warsaw"], pt: ["Portugal", "Lisbon"], jp: ["Japan", "Tokyo"],
};
const placeFromAddressObj = (a: unknown): string => {
  if (!a) return "";
  if (typeof a === "string") return placeFromText(a);
  const o = a as Record<string, unknown>;
  const country = typeof o.addressCountry === "string" ? o.addressCountry : (o.addressCountry as { name?: string } | undefined)?.name;
  return [o.addressLocality, o.addressRegion || country].filter((x): x is string => typeof x === "string" && !!x).join(", ");
};

// ───────── keywords ─────────
const STOP = new Set(("the and for with that this from your you our are was were will can has have had not but all any more most other their they them his her its who what when where which how why " +
  "about into over under than then also just only very much many such each both few some own same too out off per via use used using get gets make makes made new one two three first best top free online " +
  "site website page pages home contact privacy policy terms conditions cookies cookie login sign signup register read learn click here view see menu search skip content copyright rights reserved " +
  "company team blog news help support faq careers jobs services service products product solutions solution work works working want need needs like love people helping across every while through within without " +
  "let lets start now today get started book demo request quote call email phone address hours monday friday saturday sunday welcome please thank thanks").split(" "));
const words = (s: string) => (s.toLowerCase().match(/[a-z][a-z-]*/g) ?? []).map((w) => (w.length >= 3 && !STOP.has(w) ? w : null));

export function extractKeywords(parts: { title: string; description: string; headings: string[]; text: string }, max = 12): string[] {
  const score = new Map<string, number>();
  const count = new Map<string, number>();
  const add = (seq: (string | null)[], weight: number) => {
    for (let i = 0; i < seq.length; i++) {
      const w = seq[i];
      if (!w) continue;
      score.set(w, (score.get(w) ?? 0) + weight); count.set(w, (count.get(w) ?? 0) + 1);
      const n = seq[i + 1];
      if (n) { const bi = `${w} ${n}`; score.set(bi, (score.get(bi) ?? 0) + weight * 2); count.set(bi, (count.get(bi) ?? 0) + 1); }
    }
  };
  add(words(parts.title), 5); add(words(parts.description), 4);
  for (const h of parts.headings) add(words(h), 3);
  add(words(parts.text.slice(0, 7000)), 1);
  const ranked = [...score.entries()].filter(([k]) => !k.includes(" ") ? (count.get(k) ?? 0) >= 2 : (count.get(k) ?? 0) >= 2 || (score.get(k) ?? 0) >= 8).sort((a, b) => b[1] - a[1]).map(([k]) => k);
  const out: string[] = [];
  for (const k of ranked) {
    if (!k.includes(" ") && out.some((o) => o.includes(k))) continue; // unigram already covered by a phrase
    if (k.includes(" ") && out.some((o) => !o.includes(" ") && k.includes(o))) out.splice(out.findIndex((o) => !o.includes(" ") && k.includes(o)), 1);
    out.push(k);
    if (out.length >= max) break;
  }
  return out;
}

// ───────── page extraction ─────────
const ORG = /Organization|LocalBusiness|Corporation|EducationalOrganization|Store|Restaurant|MedicalBusiness|ProfessionalService|Dentist|LegalService/i;

function extract(html: string) {
  const $ = cheerio.load(html);
  const description = ($('meta[name="description"]').attr("content") || $('meta[property="og:description"]').attr("content") || "").trim();
  const title = ($('meta[property="og:site_name"]').attr("content") || $("title").first().text() || "").replace(/\s+/g, " ").trim();
  const headings = $("h1,h2,h3").map((_, e) => $(e).text().replace(/\s+/g, " ").trim()).get().filter((t) => t.length > 3 && t.length < 120);
  const ld: Record<string, unknown>[] = [];
  $('script[type="application/ld+json"]').each((_, e) => {
    try { const j = JSON.parse($(e).contents().text()); ld.push(...(Array.isArray(j) ? j : (j["@graph"] as unknown[]) ?? [j]) as Record<string, unknown>[]); } catch { /* invalid JSON-LD */ }
  });
  const org = ld.find((x) => ORG.test(String(Array.isArray(x["@type"]) ? x["@type"].join(" ") : x["@type"] ?? "")));
  const emails = new Set<string>(), phones = new Set<string>(), socials = new Set<string>();
  $("a[href]").each((_, a) => {
    const h = $(a).attr("href") ?? "";
    if (/^mailto:/i.test(h)) emails.add(h.slice(7).split("?")[0].toLowerCase());
    else if (/^tel:/i.test(h)) phones.add(h.slice(4).trim());
    else if (/(linkedin\.com\/(company|school)|twitter\.com|x\.com|facebook\.com|instagram\.com|youtube\.com|github\.com)\//i.test(h)) socials.add(h.split("?")[0]);
  });
  $("script,style,noscript,svg").remove();
  const fullText = $("body").text().replace(/\s+/g, " ").trim(); // includes the footer, where addresses live
  $("nav,footer,form").remove();
  const text = $("body").text().replace(/\s+/g, " ").trim();
  return { $, title, description, headings, text, fullText, org, emails: [...emails], phones: [...phones], socials: [...socials] };
}

export async function readSite(input: string): Promise<SiteRead> {
  const website = normalizeUrl(input);
  const domain = domainOf(website) ?? website;
  const empty: SiteRead = { website, domain, ok: false, name: domain, title: "", description: "", headings: [], text: "", pages: [], keywords: [], emails: [], phones: [], socials: [], location: null };
  let home;
  try { home = await fetchPage(website); } catch (e) { return { ...empty, note: `Could not open the website (${(e as Error).message}).` }; }
  if (home.status >= 400) return { ...empty, note: `The website answered with HTTP ${home.status}, so it could not be read.` };
  const h = extract(home.html);
  const base = new URL(home.finalUrl);
  const links = new Set<string>();
  h.$("a[href]").each((_, a) => {
    try {
      const u = new URL(h.$(a).attr("href")!, base);
      if (u.hostname === base.hostname && u.pathname !== "/" && PAGE_HINT.test(u.pathname + " " + h.$(a).text())) links.add(u.origin + u.pathname);
    } catch { /* ignore malformed href */ }
  });
  const extra = (await Promise.all([...links].slice(0, 3).map(async (u) => { try { const p = await fetchPage(u); return p.status < 400 ? { u, ...extract(p.html) } : null; } catch { return null; } }))).filter((x): x is NonNullable<typeof x> => !!x);
  const all = [h, ...extra];

  const headings = [...new Set(all.flatMap((x) => x.headings))].slice(0, 30);
  const text = all.map((x) => x.text).join(" ").slice(0, 9000);
  const org = all.map((x) => x.org).find(Boolean) as Record<string, unknown> | undefined;
  const description = h.description || (typeof org?.description === "string" ? org.description : "");
  const name = (typeof org?.name === "string" && org.name) || h.title.split(/\s[|–—-]\s/)[0].trim() || domain;

  let location: LocationGuess | null = null;
  const ldPlace = placeFromAddressObj(org?.address);
  if (ldPlace) location = { place: ldPlace, basis: "structured data on your site" };
  else {
    const t = all.map((x) => placeFromText(x.fullText)).find(Boolean);
    const city = t ? "" : cityInHeadline(`${h.title} ${description}`);
    if (t) location = { place: t, basis: "address on your site" };
    else if (city) location = { place: city, basis: "city named in your page title or description" };
    else {
      const tld = domain.split(".").pop() ?? "";
      const c = TLD[tld];
      if (c) location = { place: `${c[1]}, ${c[0]}`, basis: `.${tld} domain (country only, using its largest city)` };
    }
  }

  return {
    website, domain, ok: true, name, title: h.title, description, headings, text, pages: [home.finalUrl, ...extra.map((x) => x.u)], location,
    keywords: extractKeywords({ title: h.title, description, headings, text }).filter((k) => !k.split(" ").some((w) => domain.toLowerCase().startsWith(w) && w.length > 4 || w === domain.split(".")[0].toLowerCase())),
    emails: [...new Set(all.flatMap((x) => x.emails))].slice(0, 5), phones: [...new Set(all.flatMap((x) => x.phones))].slice(0, 3), socials: [...new Set(all.flatMap((x) => x.socials))].slice(0, 6),
  };
}

/** For a visitor with no website: the text they typed stands in for the site. Nothing is fetched. */
export function siteFromBrief(name: string, brief: string): SiteRead {
  const text = brief.trim().slice(0, 4000);
  return { website: "", domain: name, ok: text.length > 0, note: text ? undefined : "No description was given.", name, title: name, description: text.slice(0, 300), headings: [], text, pages: [], keywords: [], emails: [], phones: [], socials: [], location: null };
}
