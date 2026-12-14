import { env } from "@/lib/core/env";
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
  [/marketing|advertis/i, "office", "advertising_agency"], [/it\b|software|tech/i, "office", "it"],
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
export async function searchOsm(opts: { industry: string; location: string; limit: number; area?: { type: string; id: number } }): Promise<Candidate[]> {
  const tags = tagsForIndustry(opts.industry);
  if (!tags.length) throw new Error(`No OpenStreetMap category known for "${opts.industry}". Try Exa, or a more common business type.`);
  let body: string;
  const areaId = opts.area ? (opts.area.type === "relation" ? 3600000000 : opts.area.type === "way" ? 2400000000 : 0) + opts.area.id : 0;
  if (opts.area && areaId > 2400000000) {
    const where = tags.map((t) => `nwr["${t.key}"="${t.value}"]["website"](area.a);nwr["${t.key}"="${t.value}"]["contact:website"](area.a);`).join("");
    body = `[out:json][timeout:60];area(${areaId})->.a;(${where});out tags center ${opts.limit * 2};`;
  } else {
    const geo = await geocode(opts.location);
    if (!geo) throw new Error(`Could not find "${opts.location}" on OpenStreetMap.`);
    const [s, w, n, e] = geo.bbox;
    // Cap the box so a very large place can't time out the public Overpass server.
    const cap = (a: number, b: number, max: number) => (b - a > max ? [(a + b) / 2 - max / 2, (a + b) / 2 + max / 2] : [a, b]);
    const [s2, n2] = cap(s, n, 0.3);
    const [w2, e2] = cap(w, e, 0.4);
    const box = `${s2},${w2},${n2},${e2}`;
    body = `[out:json][timeout:45];(${tags.map((t) => `nwr["${t.key}"="${t.value}"]["website"](${box});nwr["${t.key}"="${t.value}"]["contact:website"](${box});`).join("")});out tags center ${opts.limit * 2};`;
  }
  const res = await overpassPost(body);
  const data = (await res.json()) as { elements: { type: string; id: number; lat?: number; lon?: number; center?: { lat: number; lon: number }; tags?: Record<string, string> }[] };
  const out: Candidate[] = [];
  for (const el of data.elements) {
    const t = el.tags ?? {};
    const name = t.name;
    const website = t.website ?? t["contact:website"];
    if (!name || !website) continue;
    const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
    out.push({
      name,
      website,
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

/** The public Overpass servers shed load with 429/502/503/504; retry a few times with back-off. */
async function overpassPost(body: string): Promise<Response> {
  let last = 0;
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await new Promise((r) => setTimeout(r, attempt * 4000));
    const res = await fetch(env.OVERPASS_URL, {
      method: "POST",
      headers: { ...headers(), "content-type": "application/x-www-form-urlencoded" },
      body: `data=${encodeURIComponent(body)}`,
      signal: AbortSignal.timeout(75_000),
    });
    if (res.ok) return res;
    last = res.status;
    if (![429, 502, 503, 504].includes(res.status)) break;
  }
  throw new Error(`OpenStreetMap's Overpass server is busy or unavailable (HTTP ${last}). Try again in a minute.`);
}
