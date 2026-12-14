import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import type { SiteRead } from "./site";

// ───────── market research ─────────

export type Research = { description: string; productsServices: string; painPoints: string; usps: string; competitors: string; industriesMentioned: string[]; keywords: string[]; by: "ai" | "heuristic" };

const INDUSTRIES: [string, RegExp][] = [
  ["dental clinic", /dent(al|ist)/gi], ["restaurant", /restaurant|café|cafe\b|catering/gi], ["law firm", /law firm|attorney|legal services/gi],
  ["real estate agency", /real estate|realtor|property manag/gi], ["gym", /\bgym\b|fitness|personal train/gi], ["hair salon", /salon|barber/gi],
  ["accounting firm", /accountant|accounting|bookkeep|tax prep/gi], ["plumber", /plumb|hvac|electrician/gi], ["auto repair shop", /auto repair|mechanic|car dealer/gi],
  ["medical clinic", /clinic|physician|medical practice|healthcare provider/gi], ["marketing agency", /marketing agency|digital marketing|\bseo\b/gi],
  ["construction company", /construction|contractor|roofing/gi], ["school", /\bschools?\b|tutoring|education provider/gi], ["hotel", /\bhotels?\b|hospitality|lodging/gi],
  ["veterinary clinic", /veterinar|\bvets?\b|pet care/gi], ["retail store", /retail|boutique/gi],
];
export const industriesIn = (text: string) =>
  INDUSTRIES.map(([n, re]) => [n, (text.match(re) ?? []).length] as const).filter(([, c]) => c >= 2).sort((a, b) => b[1] - a[1]).map(([n]) => n).slice(0, 3);

const researchSchema = z.object({
  description: z.string().max(500), productsServices: z.string().max(400), painPoints: z.string().max(500), usps: z.string().max(400),
  competitors: z.string().max(300), industriesMentioned: z.array(z.string()).max(5),
  keywords: z.array(z.string().max(40)).max(12),
});

/** Without a meta description: the first real sentence of the page text (not a nav heading like "Contact Us"). */
const GENERIC = /^(home|contact|about|menu|login|sign|register|courses?|services?|gallery|blog|news|faq)\b/i;
function firstSentence(site: SiteRead) {
  const sentence = site.text.split(/(?<=[.!?])\s+/).find((x) => x.length >= 50 && x.length <= 260 && !GENERIC.test(x));
  if (sentence) return sentence.trim();
  return site.headings.find((h) => h.length >= 25 && !GENERIC.test(h) && h.toLowerCase() !== site.name.toLowerCase()) ?? "";
}

export async function researchMarket(site: SiteRead): Promise<Research> {
  if (aiEnabled() && site.ok) {
    try {
      const { data } = await generateJson({
        name: "market_research", schema: researchSchema, temperature: 0.2,
        system: "You are a B2B market research analyst. From the company's own website text, summarise what it sells, the customer pain points it addresses, what differentiates it, and the market it sits in. Use only what the text supports. Name competitors only if the text mentions them; otherwise return an empty string. Also extract 6 to 12 short keywords or phrases (products, services, topics a buyer would search for) taken from the text. Plain text, no markdown.",
        user: `Website ${site.domain}\nTitle: ${site.title}\nMeta: ${site.description}\nKeywords: ${site.keywords.join(", ")}\n${untrusted("website", site.text, 7000)}`,
      });
      return { ...data, by: "ai" };
    } catch { /* fall through to the deterministic summary */ }
  }
  return {
    description: site.description || firstSentence(site),
    productsServices: site.headings.filter((h) => !/^(home|contact|about|menu)/i.test(h)).slice(0, 4).join("; "),
    painPoints: "", usps: "", competitors: "", industriesMentioned: industriesIn(site.text), keywords: site.keywords, by: "heuristic",
  };
}

// ───────── campaign segments, ICP, competitors ─────────

export type Segment = {
  name: string; industry: string; rationale: string; keywords: string[]; pain?: string;
  /** What you would say to this audience, one line. */
  offer?: string;
  /** Three traits that decide whether someone belongs to this audience. */
  criteria?: string[];
  /** AI estimate of how many such companies or people exist in the market. Never a database count. */
  estCompanies?: number;
  /** Real organisations the AI believes belong here. Unverified suggestions. */
  examples?: string[];
  /** Typical size of a buyer here, for example "10 to 200 staff". */
  companySize?: string;
  /** Look-alike businesses that are NOT a fit, so the accuracy check can drop them. */
  avoid?: string[];
  /** Job titles to reach in this audience (falls back to the plan's general titles). */
  titles?: string[];
};
export type Strategy = { searches: string[]; segments: Segment[]; icp: string; titles: string[]; exclusions: string[]; competitors: string[]; by: "ai" | "heuristic" };

const strategySchema = z.object({
  searches: z.array(z.string().max(80)).max(8),
  icp: z.string().max(500),
  titles: z.array(z.string()).max(5),
  exclusions: z.array(z.string()).max(4),
  competitors: z.array(z.string()).max(6),
  segments: z.array(z.object({
    name: z.string().max(40), industry: z.string().max(40), rationale: z.string().max(200), pain: z.string().max(200), keywords: z.array(z.string()).max(5),
    offer: z.string().max(180), criteria: z.array(z.string().max(60)).min(2).max(4), estCompanies: z.number().int().min(0).max(100_000_000), examples: z.array(z.string().max(60)).max(3),
    companySize: z.string().max(40).optional(), avoid: z.array(z.string().max(60)).max(3).optional(), titles: z.array(z.string().max(40)).max(3).optional(),
  })).min(3).max(6),
});

/** Themes found on a site → the kinds of local business that typically buy this sort of thing. Used only without an AI key. */
const THEMES: { re: RegExp; label: string; segments: [string, string][] }[] = [
  { re: /cyber|security|pentest|hacking|infosec/i, label: "security", segments: [["Colleges and universities", "college"], ["IT and software companies", "software company"]] },
  { re: /course|training|bootcamp|curriculum|certification|academy|workshop/i, label: "training", segments: [["Schools", "school"], ["Colleges and universities", "college"], ["Companies", "software company"]] },
  { re: /booking|appointment|scheduling|reservation/i, label: "booking", segments: [["Dental clinics", "dental clinic"], ["Hair salons", "hair salon"], ["Gyms", "gym"]] },
  { re: /crm|lead generation|outreach|prospect|sales (team|automation)/i, label: "sales", segments: [["Marketing agencies", "marketing agency"], ["Real estate agencies", "real estate agency"], ["Insurance agencies", "insurance agency"]] },
  { re: /accounting|bookkeep|invoice|payroll|tax/i, label: "finance", segments: [["Accounting firms", "accountant"], ["Law firms", "law firm"]] },
  { re: /restaurant|menu|catering|food service|point of sale/i, label: "food", segments: [["Restaurants", "restaurant"], ["Cafes", "cafe"], ["Bakeries", "bakery"]] },
  { re: /cleaning|janitorial|facility|maintenance/i, label: "facilities", segments: [["Hotels", "hotel"], ["Gyms", "gym"], ["Clinics", "clinic"]] },
  { re: /web design|seo|branding|advertis|marketing/i, label: "marketing", segments: [["Restaurants", "restaurant"], ["Dental clinics", "dental clinic"], ["Law firms", "law firm"]] },
  { re: /real estate|property|mortgage/i, label: "real estate", segments: [["Real estate agencies", "real estate agency"], ["Insurance agencies", "insurance agency"]] },
  { re: /health|wellness|patient|medical|therapy/i, label: "health", segments: [["Clinics", "clinic"], ["Dental clinics", "dental clinic"], ["Pharmacies", "pharmacy"]] },
  { re: /fitness|workout|nutrition|yoga/i, label: "fitness", segments: [["Gyms", "gym"], ["Yoga studios", "yoga"]] },
  { re: /legal|compliance|contract|attorney/i, label: "legal", segments: [["Law firms", "law firm"], ["Accounting firms", "accountant"]] },
  { re: /recruit|talent|workforce|\bhr\b/i, label: "hr", segments: [["Software companies", "software company"], ["Marketing agencies", "marketing agency"]] },
];

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Audience types that exist as listings in public map data; used to reach six campaigns when the model or the site gave fewer. */
const FILLERS: [string, string][] = [
  ["Colleges and universities", "college"], ["IT and software companies", "software company"], ["Training institutes", "training institute"],
  ["Schools", "school"], ["Marketing and consulting agencies", "marketing agency"], ["Small and mid-size businesses", "company"],
  ["Local government offices", "government agency"], ["Retail shops", "shop"], ["Clinics and hospitals", "clinic"],
];

/** Always return at least six campaigns. Added ones are plain templates with no size estimate, and say so. */
export function ensureSix(segments: Segment[], hay: string): Segment[] {
  const out = [...segments];
  const seen = new Set(out.map((x) => x.industry.toLowerCase()));
  const add = (name: string, industry: string, why: string) => { if (out.length < 6 && !seen.has(industry)) { seen.add(industry); out.push({ name, industry, rationale: why, keywords: [] }); } };
  for (const t of THEMES) if (t.re.test(hay)) for (const [n, i] of t.segments) add(n, i, `Template: sites about ${t.label} usually sell to these.`);
  for (const [n, i] of FILLERS) add(n, i, "Template audience added so you always get six campaigns. Check it fits.");
  return out;
}

const sizeSchema = z.object({ sizes: z.array(z.object({ industry: z.string().max(60), estCompanies: z.number().int().min(0).max(100_000_000) })).max(8) });

/**
 * Fills in the market size for audiences that came without one (template audiences, or when the main plan failed).
 * It is a model's estimate of how many such organisations exist in the area, never a database count, and the card says "est.".
 * Without a working model the size stays empty rather than inventing a number.
 */
export async function estimateSizes(segments: Segment[], location: string): Promise<Segment[]> {
  const missing = segments.filter((x) => x.estCompanies == null);
  if (!missing.length || !aiEnabled()) return segments;
  try {
    const { data } = await generateJson({
      name: "market_size", schema: sizeSchema, temperature: 0,
      system: "You estimate market sizes. For each kind of organisation, give your best estimate of how many such organisations exist in the stated area (a whole number, in the same area for every item). Use the scale of the area: a city is thousands at most, a country can be hundreds of thousands. Never return 0 unless such organisations truly do not exist there. Return JSON only.",
      user: `Area: ${location || "India"}\nKinds of organisation:\n${missing.map((x) => `- ${x.industry}`).join("\n")}`,
    });
    const by = new Map(data.sizes.map((z) => [z.industry.toLowerCase().trim(), z.estCompanies]));
    return segments.map((x) => (x.estCompanies == null && by.has(x.industry.toLowerCase().trim()) ? { ...x, estCompanies: by.get(x.industry.toLowerCase().trim()) } : x));
  } catch { return segments; }
}

export async function planStrategy(site: SiteRead, r: Research, location: string, wantedIndustry = ""): Promise<Strategy> {
  if (wantedIndustry) {
    return { by: "heuristic", searches: [], segments: [{ name: titleCase(wantedIndustry), industry: wantedIndustry, rationale: "You asked for this target.", keywords: [] }], icp: `${wantedIndustry} businesses${location ? ` in ${location}` : ""}`, titles: ["Owner", "Manager", "Director"], exclusions: [], competitors: [] };
  }
  if (aiEnabled() && site.ok) {
    try {
      const { data } = await generateJson({
        name: "go_to_market", schema: strategySchema, temperature: 0.3,
        system: "You are a B2B go-to-market strategist. Given a seller, propose EXACTLY 6 distinct audiences, each becoming its own outbound campaign. Mix the kinds of buyer so the six are clearly different: when the seller's product is used by individual people include at least two audiences made of people (students, parents who pay, career switchers, professionals), at least one organisation type that employs or teaches them, and one partner or reseller type; for a seller that only sells to businesses use six business audiences. Draw on everything the seller offers (courses, services, products), not only the most repeated keyword. For each: a short `name`, `offer` = what the seller would say to them in one line, `pain` = the main problem they feel which this seller solves (one sentence), `criteria` = 3 short traits that decide whether someone belongs to the audience, `industry` = a plain real-world business type that exists as local business listings (e.g. 'dental clinic', 'college', 'software company'; for audiences of people use the closest organisation type), `estCompanies` = your best estimate of how many such companies or people exist in the seller's market (a whole number; an honest estimate, not a claim of a count), `examples` = up to 3 real organisations in the seller's market that belong to the audience, only if you are confident they exist (otherwise an empty list), `companySize` = the typical size of a buyer here (for example '10 to 200 staff'), `avoid` = up to 3 look-alike kinds of business that are NOT a fit and must be excluded, `titles` = up to 3 job titles of the person who decides in this audience, a one-sentence rationale, and 2-5 search keywords. Also list 5 to 8 search queries a buyer would type into Google when looking for this kind of product (`searches`). Also give the ideal customer profile in two sentences, the decision-maker job titles to reach, exclusions that would waste outreach, and up to 6 likely direct competitors (mark nothing as certain; these are suggestions). Base everything on the seller's information; never invent facts about the seller.",
        user: [`Seller: ${site.name} (${site.domain})`, `Offer: ${r.productsServices || r.description}`, `Pain points: ${r.painPoints}`, `Keywords from the site: ${site.keywords.join(", ")}`, `Where they operate: ${location || "unknown"}`, `Competitors named on the site: ${r.competitors || "none"}`].join("\n"),
      });
      const hayAi = `${site.keywords.join(" ")} ${site.headings.join(" ")} ${site.description} ${site.text.slice(0, 3000)}`;
      return { ...data, segments: ensureSix(data.segments, hayAi), by: "ai" };
    } catch { /* fall through to templates */ }
  }
  const seen = new Set<string>();
  const segments: Segment[] = [];
  const push = (name: string, industry: string, rationale: string) => { if (!seen.has(industry) && segments.length < 6) { seen.add(industry); segments.push({ name, industry, rationale, keywords: [] }); } };
  for (const ind of r.industriesMentioned) push(`${titleCase(ind)} companies`, ind, "Your website mentions this kind of business.");
  const hay = `${site.keywords.join(" ")} ${site.headings.join(" ")} ${site.description} ${site.text.slice(0, 3000)}`;
  for (const t of THEMES) if (t.re.test(hay)) for (const [n, i] of t.segments) push(n, i, `Template: sites about ${t.label} usually sell to these.`);
  const filled = ensureSix(segments, hay);
  segments.splice(0, segments.length, ...filled);
  const base = (r.keywords.length ? r.keywords : site.keywords).slice(0, 4);
  const searches = base.flatMap((k) => [k, location ? `${k} in ${location}` : `best ${k}`]).slice(0, 8);
  return {
    by: "heuristic", searches, segments, icp: segments.length ? `${segments.map((s) => s.name.toLowerCase()).join(", ")}${location ? ` in ${location}` : ""} that could use: ${r.productsServices || r.description || (site.keywords.slice(0, 3).join(", ") || site.name)}`.slice(0, 480) : "",
    titles: ["Owner", "Founder", "Managing Director"], exclusions: [], competitors: r.competitors ? r.competitors.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [],
  };
}
