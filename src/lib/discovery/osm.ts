import { createHash } from "node:crypto";
import { eq } from "drizzle-orm";
import { env } from "@/lib/core/env";
import { db, schema } from "@/lib/db";
import type { Candidate } from "./types";

/** Industry words → OpenStreetMap tag filters. Extend freely. */
export const OSM_TAGS: [RegExp, string, string][] = [
  [/dent/i, "amenity", "dentist"], [/orthodont/i, "healthcare", "dentist"],
  [/clinic|medical|doctor|physician/i, "amenity", "clinic"], [/physio/i, "healthcare", "physiotherapist"],
  [/veterin|vet\b|pet clinic/i, "amenity", "veterinary"], [/pharmac/i, "amenity", "pharmacy"],
  [/restaurant|bistro|dining/i, "amenity", "restaurant"], [/cafe|coffee/i, "amenity", "cafe"], [/bar\b|pub\b/i, "amenity", "bar"],
  [/gym|fitness/i, "leisure", "fitness_centre"], [/yoga|pilates/i, "sport", "yoga"],
  [/college|universit|institute|polytechnic/i, "amenity", "college"], [/universit/i, "amenity", "university"],
  [/hair|barber|salon/i, "shop", "hairdresser"], [/beauty|spa\b/i, "shop", "beauty"], [/nail/i, "shop", "beauty"],
  [/lawyer|law firm|attorney|solicitor/i, "office", "lawyer"], [/account|bookkeep|tax/i, "office", "accountant"],
  [/real estate|estate agent|realtor/i, "office", "estate_agent"], [/insurance/i, "office", "insurance"],
  [/architect/i, "office", "architect"], [/plumb/i, "craft", "plumber"], [/electric/i, "craft", "electrician"],
  [/hvac|heating|air condition/i, "craft", "hvac"], [/roof/i, "craft", "roofer"], [/carpent|joiner/i, "craft", "carpenter"],
  [/car repair|auto repair|mechanic|garage/i, "shop", "car_repair"], [/car dealer|auto dealer/i, "shop", "car"],
  [/hotel/i, "tourism", "hotel"], [/photograph/i, "craft", "photographer"], [/florist/i, "shop", "florist"],
  [/bakery/i, "shop", "bakery"], [/optic|optometr/i, "shop", "optician"], [/school|tutor/i, "amenity", "school"],
  [/daycare|nursery|child care/i, "amenity", "kindergarten"], [/cleaning|laundry/i, "shop", "laundry"],
  [/marketing|advertis/i, "office", "advertising_agency"],
  // The broad audiences an AI plan often names.
  [/retail|\bstores?\b|\bshops?\b/i, "shop", "supermarket"], [/retail|\bstores?\b|\bshops?\b/i, "shop", "electronics"], [/retail|\bstores?\b|\bshops?\b/i, "shop", "hardware"],
  [/trading|trader|wholesal|distribut/i, "shop", "wholesale"], [/trading|trader|wholesal|distribut/i, "shop", "trade"],
  [/manufactur|factor(y|ies)|industrial/i, "man_made", "works"], [/manufactur|factor(y|ies)|industrial|trading|trader|distribut/i, "office", "company"],
  [/professional services?|consult/i, "office", "consulting"], [/professional services?/i, "office", "accountant"],
  [/small (business|compan)|\bsmes?\b|\bmsmes?\b|\bstartups?\b/i, "office", "company"], [/it\b|software|tech/i, "office", "it"],
];

export function tagsForIndustry(text: string): { key: string; value: string }[] {
  const out = new Map<string, { key: string; value: string }>();
  for (const [re, key, value] of OSM_TAGS) if (re.test(text)) out.set(`${key}=${value}`, { key, value });
  return [...out.values()].slice(0, 3);
}

const headers = () => ({ "user-agent": env.HTTP_USER_AGENT, accept: "application/json" });

export async function geocode(place: string): Promise<{ bbox: [number, number, number, number]; display: string } | null> {
  const url = `${env.NOMINATIM_URL}?${new URLSearchParams({ q: place, format: "json", limit: "1" })}`;
  const res = await fetch(url, { headers: headers(), signal: AbortSignal.timeout(20_000) });
  if (!res.ok) throw new Error(`Nominatim ${res.status}`);
  const rows = (await res.json()) as { boundingbox: string[]; display_name: string }[];
  const r = rows[0];
  if (!r) return null;
  const [s, n, w, e] = r.boundingbox.map(Number);
  return { bbox: [s, w, n, e], display: r.display_name };
}

/** `area` searches a whole state or country by its OpenStreetMap boundary; otherwise a box around the place. */
export async function searchOsm(opts: { industry: string; location: string; limit: number; area?: { type: string; id: number }; tile?: [number, number, number, number]; limitMs?: number; around?: { lat: number; lon: number; radiusM: number } }): Promise<Candidate[]> {
  const tags = tagsForIndustry(opts.industry);
  if (!tags.length) throw new Error(`No OpenStreetMap category known for "${opts.industry}". Try Exa, or a more common business type.`);
  let body: string;
  const areaId = opts.area ? (opts.area.type === "relation" ? 3600000000 : opts.area.type === "way" ? 2400000000 : 0) + opts.area.id : 0;
  if (opts.around) {
    const a = `around:${opts.around.radiusM},${opts.around.lat},${opts.around.lon}`;
    const where = tags.map((t) => `nwr["${t.key}"="${t.value}"]["website"](${a});nwr["${t.key}"="${t.value}"]["contact:website"](${a});nwr["${t.key}"="${t.value}"]["phone"](${a});`).join("");
    body = `[out:json][timeout:25];(${where});out tags center ${opts.limit * 2};`;
  } else if (opts.area && areaId > 2400000000) {
    const tl = opts.tile ? `(${opts.tile.join(",")})` : ""; // a tile keeps one big area from timing out and lets tiles run side by side
    const where = tags.map((t) => `nwr["${t.key}"="${t.value}"]["website"](area.a)${tl};nwr["${t.key}"="${t.value}"]["contact:website"](area.a)${tl};nwr["${t.key}"="${t.value}"]["phone"](area.a)${tl};`).join("");
    body = `[out:json][timeout:40];area(${areaId})->.a;(${where});out tags center ${opts.limit * 2};`;
  } else {
    const geo = await geocode(opts.location);
    if (!geo) throw new Error(`Could not find "${opts.location}" on OpenStreetMap.`);
    const [s, w, n, e] = geo.bbox;
    // Cap the box so a very large place can't time out the public Overpass server.
    const cap = (a: number, b: number, max: number) => (b - a > max ? [(a + b) / 2 - max / 2, (a + b) / 2 + max / 2] : [a, b]);
    const [s2, n2] = cap(s, n, 0.3);
    const [w2, e2] = cap(w, e, 0.4);
    const box = `${s2},${w2},${n2},${e2}`;
    body = `[out:json][timeout:45];(${tags.map((t) => `nwr["${t.key}"="${t.value}"]["website"](${box});nwr["${t.key}"="${t.value}"]["contact:website"](${box});nwr["${t.key}"="${t.value}"]["phone"](${box});`).join("")});out tags center ${opts.limit * 2};`;
  }
  const data = await cachedOverpass(body, opts.limitMs);
  const out: Candidate[] = [];
  for (const el of data.elements) {
    const t = el.tags ?? {};
    const name = t.name;
    const website = t.website ?? t["contact:website"];
    // A listing with only a phone number is kept too: the website is searched for later, and the number alone is useful for WhatsApp.
    if (!name || (!website && !(t.phone ?? t["contact:phone"]))) continue;
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    out.push({
      name,
      website: website ?? null,
      emails: (t.email ?? t["contact:email"]) ? [String(t.email ?? t["contact:email"]).toLowerCase().split(";")[0].trim()] : undefined,
      phone: t.phone ?? t["contact:phone"] ?? null,
      address: street || null,
      city: t["addr:city"] ?? null,
      region: t["addr:state"] ?? null,
      country: t["addr:country"] ?? null,
      lat: el.lat ?? el.center?.lat ?? null,
      lon: el.lon ?? el.center?.lon ?? null,
      industry: opts.industry,
      sourceRef: `${el.type}/${el.id}`,
      sourceUrl: `https://www.openstreetmap.org/${el.type}/${el.id}`,
    });
    if (out.length >= opts.limit) break;
  }
  return out;
}

/** Public Overpass servers (all run the same open data). The configured one is tried first. */
const OVERPASS_DEFAULT = "https://overpass-api.de/api/interpreter";
const mirrors = () => [...new Set([
  // A server the owner configured goes first. The default main server bans addresses that send too much, so it is not first.
  ...(env.OVERPASS_URL !== OVERPASS_DEFAULT ? [env.OVERPASS_URL] : []),
  "https://overpass.private.coffee/api/interpreter", "https://overpass.kumi.systems/api/interpreter",
  "https://maps.mail.ru/osm/tools/overpass/api/interpreter", OVERPASS_DEFAULT,
])];
type OverpassData = { elements: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };

/**
 * The public Overpass servers are often busy (429/502/504) or slow. Ask the first; if it errors, or has not answered after 9 s,
 * ask the next at the same time and use whichever replies first. The slower requests are cancelled.
 */
const CACHE_MS = 7 * 24 * 3600_000;
/** The same question to the map servers is answered from our own copy for a week. Empty answers are not kept. */
async function cachedOverpass(body: string, limitMs?: number): Promise<OverpassData> {
  const key = createHash("sha256").update(body).digest("hex");
  try {
    const [hit] = await db.select().from(schema.overpassCache).where(eq(schema.overpassCache.key, key));
    if (hit && Date.now() - hit.createdAt < CACHE_MS) return JSON.parse(hit.body) as OverpassData;
  } catch { /* a cache problem must never stop a search */ }
  return overpassGate(async () => {
    const run = overpassPost(body);
    // Kept for next time even if this search gave up waiting: a slow tile is stored when it finally arrives.
    void run.then(async (data) => {
      if (!data.elements.length) return;
      try { await db.insert(schema.overpassCache).values({ key, body: JSON.stringify(data), createdAt: Date.now() }).onConflictDoUpdate({ target: schema.overpassCache.key, set: { body: JSON.stringify(data), createdAt: Date.now() } }); } catch { /* ignore */ }
    }).catch(() => {});
    if (!limitMs) return run;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const late = new Promise<never>((_, rej) => { timer = setTimeout(() => rej(new Error(`took longer than ${Math.round(limitMs / 1000)} s, skipped (it keeps loading and is saved for next time)`)), limitMs); });
    try { return await Promise.race([run, late]); } finally { clearTimeout(timer); }
  });
}

/** At most four map queries at once, so many searches running together stay polite to the free public servers. */
let active = 0;
const waiting: (() => void)[] = [];
async function overpassGate<T>(fn: () => Promise<T>): Promise<T> {
  if (active >= 4) await new Promise<void>((r) => waiting.push(r));
  active++;
  try { return await fn(); } finally { active--; waiting.shift()?.(); }
}

function overpassPost(body: string): Promise<OverpassData> {
  const urls = mirrors();
  return new Promise<OverpassData>((resolve, reject) => {
    const ctrls: AbortController[] = [];
    let next = 0, failed = 0, done = false, last = 0;
    let timer: ReturnType<typeof setTimeout> | undefined;
    const fail = (code: number) => {
      last = code || last; failed++;
      if (done) return;
      if (next < urls.length) launch();
      else if (failed >= urls.length) { done = true; reject(new Error(`OpenStreetMap's Overpass servers are busy or unavailable (HTTP ${last || "timeout"}). Try again in a minute.`)); }
    };
    const launch = () => {
      if (done || next >= urls.length) return;
      const url = urls[next++];
      clearTimeout(timer);
      if (next < urls.length) timer = setTimeout(launch, 9000);
      const ctrl = new AbortController();
      ctrls.push(ctrl);
      const kill = setTimeout(() => ctrl.abort(), 50_000);
      fetch(url, { method: "POST", headers: { ...headers(), "content-type": "application/x-www-form-urlencoded" }, body: `data=${encodeURIComponent(body)}`, signal: ctrl.signal })
        .then(async (res) => {
          if (done) return;
          // Some servers answer 200 with an HTML or XML error page, or with a JSON ban notice, so the body must really be map data.
          let data: OverpassData | null = null;
          if (res.ok) { try { const j = JSON.parse(await res.text()) as Partial<OverpassData>; if (Array.isArray(j.elements)) data = j as OverpassData; } catch { /* not JSON */ } }
          clearTimeout(kill);
          if (done) return;
          if (data) { done = true; clearTimeout(timer); for (const c of ctrls) if (c !== ctrl) c.abort(); resolve(data); }
          else fail(res.ok ? 502 : res.status);
        })
        .catch(() => { clearTimeout(kill); fail(0); });
    };
    launch();
  });
}
