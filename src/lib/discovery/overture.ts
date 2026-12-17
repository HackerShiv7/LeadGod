import { env, features } from "@/lib/core/env";
import { geocode } from "./osm";
import { placeLadder, type Rung } from "./geo";
import type { Candidate } from "./types";

/**
 * Overture Maps places (https://overturemaps.org, CDLA Permissive 2.0): about 72 million businesses worldwide with website,
 * phone and often an email. Queried through the scraper sidecar (DuckDB reading the public files), so there is no key,
 * no per-search fee and no rate limit to be banned by. Each place carries a confidence score; low ones are dropped.
 */

/** Profession text → a regex over Overture's category path (taxonomy.hierarchy, lowercase, joined with ">"). */
const CATEGORY_PATTERNS: [RegExp, string][] = [
  [/dent|orthodont/i, "dentist|dental"],
  [/clinic|medical|doctor|physician|hospital/i, "clinic|doctor|hospital|medical|physician"],
  [/physio/i, "physiotherap"], [/veterin|pet clinic/i, "veterinar"], [/pharmac/i, "pharmac"],
  [/restaurant|bistro|dining/i, "restaurant"], [/cafe|coffee/i, "cafe|coffee"], [/\bbar\b|\bpub\b/i, "bar|pub"],
  [/gym|fitness/i, "gym|fitness"], [/yoga|pilates/i, "yoga|pilates"],
  [/engineering college|polytechnic/i, "college|university|engineering"],
  [/college|universit/i, "college|university"], [/institute|training|coaching|academy/i, "school|college|education|training|tutor|coaching"],
  [/school/i, "school|education"], [/tutor/i, "tutor|coaching|education"],
  [/hair|barber|salon/i, "hair|barber|salon"], [/beauty|spa\b|nail/i, "beauty|spa|nail|cosmetic"],
  [/lawyer|law firm|attorney|solicitor|legal/i, "lawyer|attorney|legal|law_"], [/account|bookkeep|tax/i, "accountant|accounting|tax"],
  [/real estate|estate agent|realtor|property/i, "real_estate"], [/insurance/i, "insurance"], [/architect/i, "architect"],
  [/plumb/i, "plumb"], [/electric/i, "electrician|electrical"], [/hvac|heating|air condition/i, "hvac|heating|air_conditioning"],
  [/roof/i, "roof"], [/carpent|joiner/i, "carpent"], [/car repair|auto repair|mechanic|garage|automotive repair/i, "automotive_repair|car_repair|auto_repair|mechanic"],
  [/car dealer|auto dealer/i, "car_dealer|automotive_dealer"], [/automotive|vehicle|motor/i, "automotive|vehicle|car_|motor"],
  [/hotel|resort|lodging/i, "hotel|resort|lodging"], [/photograph/i, "photograph"], [/florist/i, "florist"],
  [/bakery/i, "bakery"], [/optic|optometr/i, "optic|optometr|eyewear"], [/daycare|nursery|child care|preschool/i, "daycare|child_care|preschool|nursery"],
  [/cleaning|laundry/i, "cleaning|laundry"], [/marketing|advertis|branding|seo|web design/i, "advertising|marketing|design"],
  [/software|saas|it services?|it company|technology|tech\b|it consult/i, "software|it_service|technology|computer|technical_service|internet|web_design|data"],
  [/consult|management/i, "consult|business_management|professional_service"], [/recruit|staffing|hr\b/i, "recruit|staffing|employment"],
  [/bank|finance|lending|financial/i, "bank|financial|lending|loan"], [/manufactur|factory|industrial|plant/i, "manufactur|factory|industrial|machinery"],
  [/construction|contractor|builder/i, "construction|contractor|builder"], [/retail|shop|store/i, "shop|store|retail"],
  [/logistic|transport|courier|freight/i, "logistic|transport|courier|freight|shipping"], [/ngo|non.?profit|charity|foundation/i, "nonprofit|charity|organization"],
  [/government|municipal|public sector/i, "government|public_service"], [/hardware|reseller|distributor|wholesale/i, "wholesale|hardware|computer|distribut"],
];
const GENERIC = new Set(["company", "companies", "services", "service", "business", "businesses", "firm", "firms", "center", "centre", "centers", "group", "private", "limited", "solutions"]);

/** Category regex for a profession: a known mapping, or else the profession's own distinctive words (4+ letters, not generic). */
export function overturePattern(industry: string): string | null {
  // The first (most specific) rule wins, so "dental clinic" stays dental instead of also pulling in every kind of clinic.
  const hit = CATEGORY_PATTERNS.find(([re]) => re.test(industry));
  if (hit) return hit[1];
  const words = industry.toLowerCase().split(/[^a-z]+/).filter((w) => w.length >= 5 && !GENERIC.has(w)).map((w) => w.replace(/(ing|ers|er|s)$/, ""));
  return words.length ? [...new Set(words)].slice(0, 4).join("|") : null;
}
export const overtureSupports = (industry: string) => features.scraper() && overturePattern(industry) !== null;

type Row = { id: string; name: string; website: string | null; email: string | null; phone: string | null; address: string | null; city: string | null; region: string | null; country: string | null; lat: number | null; lon: number | null; category: string | null; confidence: number };

/**
 * The places service runs two lookups at a time. With six audiences searching at once, the other lookups used to wait inside the request
 * and hit its time limit. Queueing here means the time limit only starts when a lookup really begins.
 */
let active = 0;
const waiting: (() => void)[] = [];
async function slot<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 2) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

async function query(body: { bbox: number[]; pattern: string; limit: number; country?: string; ordered: boolean; min_confidence: number }): Promise<Row[]> {
  const res = await slot(() => fetch(`${env.SCRAPER_URL}/places`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body), signal: AbortSignal.timeout(150_000) }));
  const j = (await res.json().catch(() => ({}))) as { rows?: Row[]; error?: string };
  if (!res.ok) throw new Error(`Overture lookup failed: ${j.error ?? res.status}`);
  return j.rows ?? [];
}

const toCandidate = (r: Row, industry: string): Candidate & { emails?: string[] } => ({
  name: r.name.trim(), website: r.website, phone: r.phone, address: r.address, city: r.city, region: r.region, country: r.country,
  lat: r.lat, lon: r.lon, industry, description: r.category ? `Overture category: ${r.category.replace(/_/g, " ")}` : null,
  sourceRef: r.id, sourceUrl: "https://overturemaps.org", emails: r.email ? [r.email.toLowerCase()] : undefined,
});

/**
 * City first (best-scored places), then its state, then its country, until `limit` places are found.
 * Wider boxes are not sorted (sorting would scan the whole box), so they take whatever matches first.
 */
export async function overtureLadder(industry: string, location: string, limit: number, note: (s: string) => Promise<unknown>, known: ReadonlySet<string> = new Set()) {
  const pattern = overturePattern(industry);
  if (!pattern) throw new Error(`No Overture category known for "${industry}".`);
  let rungs: Rung[] = [];
  try { rungs = await placeLadder(location); } catch { /* fall back to the single place */ }
  if (!rungs.length) rungs = [{ scope: "city", label: location }];
  const out: Candidate[] = [];
  const seen = new Set<string>();
  let ok = 0, lastErr: Error | null = null;
  for (const r of rungs) {
    if (out.length >= limit) break;
    if (r.scope === "continent") continue; // too large to scan; the web-search step widens further
    try {
      const geo = await geocode(r.scope === "city" ? location : r.label);
      if (!geo) throw new Error(`Could not find "${r.label}"`);
      const [s, w, n, e] = geo.bbox;
      const rows = await query({ bbox: [w, s, e, n], pattern, limit: limit - out.length + 10 + Math.min(known.size, 200), country: r.scope === "country" ? r.countryCode : undefined, ordered: r.scope === "city", min_confidence: 0.4 });
      ok++;
      let added = 0;
      for (const row of rows) { const c = toCandidate(row, industry); if (!seen.has(row.id) && !known.has(c.sourceRef) && out.length < limit) { seen.add(row.id); out.push(c); added++; } }
      await note(`Overture ${r.scope} "${r.label}": ${added} business(es)`);
    } catch (e) { lastErr = e as Error; await note(`Overture ${r.scope} "${r.label}": ${(e as Error).message.slice(0, 120)}`); }
  }
  if (!ok && lastErr) throw lastErr;
  return out;
}
