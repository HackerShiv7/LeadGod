import { sql } from "drizzle-orm";
import { env, features } from "@/lib/core/env";
import { db } from "@/lib/db";
import { placeLadder } from "./geo";
import type { Candidate } from "./types";

/**
 * Google Places (New) Text Search, the main source of businesses. Asking for a phone number puts each call in the
 * "Enterprise" price tier, which Google gives 1,000 free calls a month. The cap below stays inside that, so the bill
 * stays at zero. Website is not asked for: it is looked up through the separate web search instead.
 */
const FIELDS = "nextPageToken,places.id,places.displayName,places.formattedAddress,places.location,places.nationalPhoneNumber";
export const FREE_CALLS = 1000;
/** Whatever is configured, never more than the free allowance. A small margin covers calls made outside the app. */
export const monthlyCap = () => Math.max(0, Math.min(FREE_CALLS, Number(env.GOOGLE_PLACES_MONTHLY_CAP ?? 950) || 0));

/** Google's month starts at midnight Pacific time; 07:00 UTC is never later than that. */
const monthStart = (now = new Date()) => {
  const p = new Date(now.getTime() - 7 * 3600_000);
  return Date.UTC(p.getUTCFullYear(), p.getUTCMonth(), 1, 7);
};

/** Takes one call from this month's allowance, or says no. One statement, so the web app and the worker cannot both take the last one. */
export async function reserveCall(workspaceId: string): Promise<boolean> {
  const r = await db.run(sql`insert into provider_usage (id, workspace_id, provider, operation, units, cost_cents, created_at)
    select ${crypto.randomUUID()}, ${workspaceId}, 'google_places', 'text_search', 1, 0, ${Date.now()}
    where (select coalesce(sum(units), 0) from provider_usage where provider = 'google_places' and created_at >= ${monthStart()}) < ${monthlyCap()}`);
  return r.rowsAffected > 0;
}

type Place = { id: string; displayName?: { text?: string }; formattedAddress?: string; location?: { latitude?: number; longitude?: number }; nationalPhoneNumber?: string };

/** City first, then the state, then the country, until enough businesses are found. */
export async function googlePlacesLadder(workspaceId: string, industry: string, location: string, limit: number, note: (s: string) => Promise<unknown>, known: ReadonlySet<string> = new Set()): Promise<Candidate[]> {
  if (!features.googlePlaces()) throw new Error("No Google Places key");
  let rungs: { scope: string; label: string; countryCode?: string }[] = [];
  try { rungs = (await placeLadder(location)).filter((r) => r.scope !== "continent"); } catch { /* use the plain place below */ }
  if (!rungs.length) rungs = [{ scope: "city", label: location || "India" }];
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const r of rungs) {
    if (out.length >= limit) break;
    // Further pages are asked for only when earlier results are already known: each page is one call of the free allowance.
    let pageToken: string | undefined;
    for (let page = 0; page < (known.size ? 3 : 1) && out.length < limit; page++) {
    if (!(await reserveCall(workspaceId))) {
      if (!out.length) throw new Error("This month's free Google Places allowance is used up");
      break;
    }
    const res = await fetch("https://places.googleapis.com/v1/places:searchText", {
      method: "POST",
      headers: { "content-type": "application/json", "x-goog-api-key": env.GOOGLE_PLACES_API_KEY as string, "x-goog-fieldmask": FIELDS },
      body: JSON.stringify({ textQuery: `${industry} in ${r.label}`, pageSize: 20, ...(pageToken ? { pageToken } : {}), ...(r.countryCode ? { regionCode: r.countryCode.toUpperCase() } : {}) }),
      signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Google Places ${res.status}`);
    const json = (await res.json()) as { places?: Place[]; nextPageToken?: string };
    const places = json.places ?? [];
    pageToken = json.nextPageToken;
    let n = 0;
    for (const p of places) {
      const name = p.displayName?.text;
      if (!name || seen.has(p.id) || known.has(`google/${p.id}`) || out.length >= limit) continue;
      seen.add(p.id); n++;
      out.push({ name: name.slice(0, 90), website: null, phone: p.nationalPhoneNumber ?? null, address: p.formattedAddress ?? null, city: r.scope === "city" ? r.label : null, region: r.scope === "state" ? r.label : null, lat: p.location?.latitude ?? null, lon: p.location?.longitude ?? null, industry, sourceRef: `google/${p.id}`, sourceUrl: `https://www.google.com/maps/place/?q=place_id:${p.id}` });
    }
    await note(`Google Maps in ${r.scope} "${r.label}": ${n} business(es)`);
    if (!pageToken) break;
    }
  }
  return out;
}
