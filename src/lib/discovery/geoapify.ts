import { env, features } from "@/lib/core/env";
import { originOf } from "./geo";
import type { Candidate } from "./types";

/** Business type words → Geoapify place categories. */
export const GEOAPIFY_CATEGORIES: [RegExp, string][] = [
  [/dent/i, "healthcare.dentist"], [/clinic|medical|doctor/i, "healthcare.clinic_or_praxis"], [/hospital/i, "healthcare.hospital"], [/pharmac/i, "healthcare.pharmacy"],
  [/universit/i, "education.university"], [/college|institute|polytechnic/i, "education.college"], [/school|tutor|coaching/i, "education.school"],
  [/restaurant|dining/i, "catering.restaurant"], [/cafe|coffee/i, "catering.cafe"], [/hotel/i, "accommodation.hotel"],
  [/gym|fitness|yoga/i, "sport.fitness"], [/lawyer|law firm|advocate/i, "office.lawyer"], [/account|tax|audit/i, "office.accountant"],
  [/real estate|estate agent|realtor/i, "office.estate_agent"], [/insurance/i, "office.insurance"], [/architect/i, "office.architect"],
  [/salon|hair|beauty|spa\b/i, "service.beauty"],
  [/retail|\bstores?\b|\bshops?\b/i, "commercial.supermarket"], [/retail|\bstores?\b|\bshops?\b/i, "commercial.elektronics"], [/retail|\bstores?\b|\bshops?\b/i, "commercial.houseware_and_hardware"],
  [/trading|trader|wholesal|distribut/i, "commercial.trade"], [/manufactur|factor(y|ies)|industrial/i, "production.factory"],
  [/manufactur|trading|trader|distribut|small (business|compan)|\bsmes?\b|\bmsmes?\b|\bstartups?\b/i, "office.company"],
  [/professional services?|consult/i, "office.consulting"], [/professional services?/i, "office.accountant"], [/car repair|garage|mechanic/i, "service.vehicle"], [/software|it\b|tech/i, "office.it"],
];
export const geoapifyCategories = (industry: string) => [...new Set(GEOAPIFY_CATEGORIES.filter(([re]) => re.test(industry)).map(([, c]) => c))].slice(0, 3);

type Feature = { properties: { name?: string; place_id?: string; lat?: number; lon?: number; website?: string; contact?: { phone?: string; email?: string; website?: string }; datasource?: { raw?: Record<string, string> }; address_line2?: string; city?: string; state?: string; country?: string; categories?: string[] } };

/**
 * Businesses from Geoapify Places around the place asked for (radius 40 km, then 150 km, then 400 km for the surrounding state).
 * Needs GEOAPIFY_API_KEY. Without it this throws, and the caller says so.
 */
export async function geoapifyLadder(industry: string, location: string, limit: number, note: (s: string) => Promise<unknown>, known: ReadonlySet<string> = new Set()): Promise<Candidate[]> {
  if (!features.geoapify()) throw new Error("No Geoapify key");
  const cats = geoapifyCategories(industry);
  if (!cats.length) throw new Error(`No Geoapify category known for "${industry}"`);
  const o = await originOf(location);
  if (!o) throw new Error(`Could not find "${location}"`);
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const radius of [40_000, 150_000, 400_000]) {
    if (out.length >= limit) break;
    // Someone who has searched before is paged past what they already have, so each run reaches further out.
    for (let offset = 0; offset <= (known.size ? 200 : 0) && out.length < limit; offset += 100) try {
      const url = `https://api.geoapify.com/v2/places?${new URLSearchParams({ categories: cats.join(","), filter: `circle:${o.lon},${o.lat},${radius}`, bias: `proximity:${o.lon},${o.lat}`, limit: String(known.size ? 100 : Math.min(60, limit)), offset: String(offset), apiKey: env.GEOAPIFY_API_KEY as string })}`;
      const res = await fetch(url, { signal: AbortSignal.timeout(20_000) });
      if (!res.ok) throw new Error(`Geoapify ${res.status}`);
      const j = (await res.json()) as { features?: Feature[] };
      let n = 0;
      for (const f of j.features ?? []) {
        const p = f.properties;
        if (!p.name || !p.place_id || seen.has(p.place_id) || known.has(`geoapify/${p.place_id}`) || out.length >= limit) continue;
        const raw = p.datasource?.raw ?? {};
        const website = p.website ?? p.contact?.website ?? raw.website ?? null;
        const phone = p.contact?.phone ?? raw.phone ?? null;
        const email = p.contact?.email ?? raw.email;
        if (!website && !phone) continue;
        seen.add(p.place_id); n++;
        out.push({ name: p.name, website, phone, emails: email ? [email.toLowerCase().split(";")[0].trim()] : undefined, address: p.address_line2 ?? null, city: p.city ?? null, region: p.state ?? null, country: p.country ?? null, lat: p.lat ?? null, lon: p.lon ?? null, industry, sourceRef: `geoapify/${p.place_id}`, sourceUrl: null });
      }
      await note(`Geoapify within ${radius / 1000} km: ${n} business(es)`);
    } catch (e) { await note(`Geoapify within ${radius / 1000} km: ${(e as Error).message.slice(0, 100)}`); }
  }
  return out;
}
