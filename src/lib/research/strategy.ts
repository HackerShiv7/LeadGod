import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import type { SiteRead } from "./site";

// ───────── market research ─────────

export type Research = {
  description: string; productsServices: string; painPoints: string; usps: string; competitors: string; industriesMentioned: string[]; keywords: string[]; by: "ai" | "heuristic";
  /** Kinds of organisation or person that would PAY for this, most likely first. */
  buyers?: string[];
  /** Related-looking kinds of organisation that would NOT buy (competitors, or they already do it themselves). */
  nonBuyers?: string[];
};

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
  buyers: z.array(z.string().max(60)).max(6).optional(),
  nonBuyers: z.array(z.string().max(60)).max(5).optional(),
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
        system: "You are a B2B market research analyst. From the company's own website text, summarise what it sells, the customer pain points it addresses, what differentiates it, and the market it sits in. Use only what the text supports. Name competitors only if the text mentions them; otherwise return an empty string. Also extract 6 to 12 short keywords or phrases (products, services, topics a buyer would search for) taken from the text. Then decide who PAYS: `buyers` = up to 6 kinds of organisation or person that would pay for what is sold, most likely first (think about who has the need and the budget, for example a provider of cybersecurity training sells to colleges, universities, training institutes and schools that must teach or upskill people, NOT to software companies, which build software and have no reason to buy training from a seller of student courses unless the text says so); `nonBuyers` = up to 5 kinds of organisation that look related to the topic but would not buy (they are competitors, or they do the same thing themselves). Plain text, no markdown.",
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

/**
 * Themes found on a site → the kinds of organisation that typically BUY this sort of thing. Used without an AI key, and to correct the AI.
 * `strict` themes are specific enough that nothing outside their list may be added (a cybersecurity trainer is not sold to software firms).
 * `avoid` lists look-alike audiences that are dropped even when the model suggests them.
 */
type Theme = { re: RegExp; label: string; segments: [string, string][]; strict?: boolean; avoid?: RegExp };
const THEMES: Theme[] = [
  { re: /cyber|security|pentest|hacking|infosec|ethical hack/i, label: "security training", strict: true, avoid: /software|it (services|company|compan)|saas|tech(nology)? compan|app development|web development/i,
    segments: [["Engineering colleges", "engineering college"], ["Universities", "university"], ["Arts and science colleges", "arts and science college"], ["Polytechnic and ITI institutes", "polytechnic"], ["Training institutes", "training institute"], ["Schools", "school"]] },
  { re: /course|training|bootcamp|curriculum|certification|academy|workshop/i, label: "training", segments: [["Colleges", "college"], ["Universities", "university"], ["Schools", "school"], ["Training institutes", "training institute"]] },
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

/** The themes that apply to a site. A strict theme (very specific buyers) wins over the general ones. */
const themesFor = (hay: string): Theme[] => {
  const hit = THEMES.filter((t) => t.re.test(hay));
  const strict = hit.filter((t) => t.strict);
  return strict.length ? strict : hit;
};

const titleCase = (s: string) => s.replace(/\b\w/g, (c) => c.toUpperCase());

/** Audience types that exist as listings in public map data; used to reach six campaigns when nothing more specific applies. */
const FILLERS: [string, string][] = [
  ["Colleges and universities", "college"], ["IT and software companies", "software company"], ["Training institutes", "training institute"],
  ["Schools", "school"], ["Marketing and consulting agencies", "marketing agency"], ["Small and mid-size businesses", "company"],
  ["Local government offices", "government agency"], ["Retail shops", "shop"], ["Clinics and hospitals", "clinic"],
];

const words = (x: string) => x.toLowerCase().replace(/[^a-z0-9 ]+/g, " ").split(/\s+/).filter((w) => w.length > 2 && !["and", "the", "for", "with", "companies", "company", "firms", "firm", "services"].includes(w));
/** True when an audience is one the analysis said would not buy (same significant words). */
const isNonBuyer = (seg: Pick<Segment, "name" | "industry">, nonBuyers: string[]) =>
  nonBuyers.some((n) => { const nw = words(n); if (!nw.length) return false; const sw = new Set(words(`${seg.name} ${seg.industry}`)); return nw.every((w) => sw.has(w)); });

/**
 * Cleans a plan so the buyers are right: drops audiences the analysis or the theme says would not buy, then fills up to six.
 * Fills come from the specific buyer list of the site's theme first. Generic fillers are used only when no strict theme applies,
 * so a specialist seller is never handed unrelated audiences (a plan with fewer, right campaigns beats six with wrong ones).
 */
export function ensureSix(segments: Segment[], hay: string, nonBuyers: string[] = []): Segment[] {
  const themes = themesFor(hay);
  const strict = themes.some((t) => t.strict);
  const bad = (x: Pick<Segment, "name" | "industry"> & { companySize?: string }) => /^(individual|person|people|self)/i.test(x.companySize ?? "") || isNonBuyer(x, nonBuyers) || themes.some((t) => t.avoid?.test(`${x.name} ${x.industry}`));
  const kept = segments.filter((x) => !bad(x));
  // A strict theme names the real buyers: they lead the plan, and the model's own audiences follow only if they are organisations.
  const anchors: Segment[] = strict ? themes.filter((t) => t.strict).flatMap((t) => t.segments.slice(0, 4).map(([name, industry]) => ({ name, industry, rationale: `${t.label} is bought by ${name.toLowerCase()}: they must teach or upskill people in it.`, keywords: [] as string[] }))) : [];
  const norm = (v: string) => v.toLowerCase().replace(/[^a-z ]/g, "").trim().replace(/ies$/, "y").replace(/s$/, "");
  const out: Segment[] = [];
  for (const x of [...anchors.map((a2) => kept.find((k) => norm(k.industry) === norm(a2.industry)) ?? a2), ...kept]) if (out.length < 6 && !out.some((o) => norm(o.industry) === norm(x.industry) || norm(o.name) === norm(x.name))) out.push(x);
  const seen = new Set(out.flatMap((x) => [norm(x.industry), norm(x.name)]));
  const add = (name: string, industry: string, why: string) => { if (out.length < 6 && !seen.has(norm(industry)) && !seen.has(norm(name)) && !bad({ name, industry })) { seen.add(norm(industry)); seen.add(norm(name)); out.push({ name, industry, rationale: why, keywords: [] }); } };
  for (const t of themes) for (const [n, i] of t.segments) add(n, i, `Template: sites about ${t.label} usually sell to these.`);
  if (!strict) for (const [n, i] of FILLERS) add(n, i, "Template audience added so you always get six campaigns. Check it fits.");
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
        system: "You are a B2B go-to-market strategist. Given a seller, propose EXACTLY 6 distinct audiences, each becoming its own outbound campaign. First work out who actually PAYS for what the seller offers, using the buyer analysis given (buyers in order of fit, and kinds that would not buy). Rank the audiences by how likely they are to buy: the first three must be the primary paying buyer types, in that order, and every audience must be a group that has the need and the budget. Never propose an audience listed as not buying, and never pad with a general business type just to reach six: a software company, agency or shop is not an audience unless the seller's offer clearly serves it (a seller of student training sells to institutions that teach, not to companies that build software). Vary the audiences by sub-type (for example engineering colleges, universities, polytechnics, training institutes, schools) rather than by unrelated industries. Every audience MUST be a type of ORGANISATION that exists in business and institution listings (college, university, training institute, clinic, agency...), because the platform searches organisations and then reaches the person who decides there. Never make an audience of individuals (students, career switchers, engineers): when people use the product, name the organisation that teaches, employs or pays for them instead, and put the people in `titles`. Draw on everything the seller offers (courses, services, products), not only the most repeated keyword. For each: a short `name`, `offer` = what the seller would say to them in one line, `pain` = the main problem they feel which this seller solves (one sentence), `criteria` = 3 short traits that decide whether someone belongs to the audience, `industry` = a plain real-world business type that exists as local business listings (e.g. 'dental clinic', 'college', 'software company'; for audiences of people use the closest organisation type), `estCompanies` = your best estimate of how many such companies or people exist in the seller's market (a whole number; an honest estimate, not a claim of a count), `examples` = up to 3 real organisations in the seller's market that belong to the audience, only if you are confident they exist (otherwise an empty list), `companySize` = the typical size of a buyer here (for example '10 to 200 staff'), `avoid` = up to 3 look-alike kinds of business that are NOT a fit and must be excluded, `titles` = up to 3 job titles of the person who decides in this audience, a one-sentence rationale, and 2-5 search keywords. Also list 5 to 8 search queries a buyer would type into Google when looking for this kind of product (`searches`). Also give the ideal customer profile in two sentences, the decision-maker job titles to reach, exclusions that would waste outreach, and up to 6 likely direct competitors (mark nothing as certain; these are suggestions). Base everything on the seller's information; never invent facts about the seller.",
        user: [`Seller: ${site.name} (${site.domain})`, `Offer: ${r.productsServices || r.description}`, `Pain points: ${r.painPoints}`, `Keywords from the site: ${site.keywords.join(", ")}`, `Where they operate: ${location || "unknown"}`, `Competitors named on the site: ${r.competitors || "none"}`, `Who pays, most likely first: ${(r.buyers ?? []).join("; ") || "not analysed"}`, `Would NOT buy (never propose): ${(r.nonBuyers ?? []).join("; ") || "none listed"}`].join("\n"),
      });
      const hayAi = `${site.keywords.join(" ")} ${site.headings.join(" ")} ${site.description} ${site.text.slice(0, 3000)}`;
      return { ...data, segments: ensureSix(data.segments, hayAi, r.nonBuyers ?? []), by: "ai" };
    } catch { /* fall through to templates */ }
  }
  const seen = new Set<string>();
  const segments: Segment[] = [];
  const push = (name: string, industry: string, rationale: string) => { if (!seen.has(industry) && segments.length < 6) { seen.add(industry); segments.push({ name, industry, rationale, keywords: [] }); } };
  for (const ind of r.industriesMentioned) push(`${titleCase(ind)} companies`, ind, "Your website mentions this kind of business.");
  const hay = `${site.keywords.join(" ")} ${site.headings.join(" ")} ${site.description} ${site.text.slice(0, 3000)}`;
  const filled = ensureSix(segments.filter((x) => !themesFor(hay).some((t) => t.avoid?.test(`${x.name} ${x.industry}`)) && !isNonBuyer(x, r.nonBuyers ?? [])), hay, r.nonBuyers ?? []);
  segments.splice(0, segments.length, ...filled);
  const base = (r.keywords.length ? r.keywords : site.keywords).slice(0, 4);
  const searches = base.flatMap((k) => [k, location ? `${k} in ${location}` : `best ${k}`]).slice(0, 8);
  return {
    by: "heuristic", searches, segments, icp: segments.length ? `${segments.map((s) => s.name.toLowerCase()).join(", ")}${location ? ` in ${location}` : ""} that could use: ${r.productsServices || r.description || (site.keywords.slice(0, 3).join(", ") || site.name)}`.slice(0, 480) : "",
    titles: ["Owner", "Founder", "Managing Director"], exclusions: [], competitors: r.competitors ? r.competitors.split(/[,;]/).map((x) => x.trim()).filter(Boolean) : [],
  };
}
