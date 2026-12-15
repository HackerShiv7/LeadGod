import { env } from "@/lib/core/env";

export type WebHit = { title: string; url: string; snippet: string };

export const webSearchProvider = () => (env.SERPER_API_KEY ? "serper" : env.GOOGLE_CSE_API_KEY && env.GOOGLE_CSE_ID ? "google-cse" : null);

/**
 * Google results through an official API (Serper or Google Programmable Search).
 * Google itself is never scraped. With no key this throws, and callers say so rather than inventing results.
 */
export async function webSearch(query: string, opts: { country?: string; num?: number } = {}): Promise<WebHit[]> {
  const num = Math.min(10, opts.num ?? 10);
  if (env.SERPER_API_KEY) {
    const res = await fetch("https://google.serper.dev/search", {
      method: "POST", headers: { "content-type": "application/json", "x-api-key": env.SERPER_API_KEY },
      body: JSON.stringify({ q: query, num, ...(opts.country ? { gl: opts.country.toLowerCase() } : {}) }), signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Serper ${res.status}`);
    const j = (await res.json()) as { organic?: { title?: string; link?: string; snippet?: string }[] };
    return (j.organic ?? []).flatMap((r) => (r.link ? [{ title: r.title ?? "", url: r.link, snippet: r.snippet ?? "" }] : []));
  }
  if (env.GOOGLE_CSE_API_KEY && env.GOOGLE_CSE_ID) {
    const res = await fetch(`https://www.googleapis.com/customsearch/v1?${new URLSearchParams({ key: env.GOOGLE_CSE_API_KEY, cx: env.GOOGLE_CSE_ID, q: query, num: String(num), ...(opts.country ? { gl: opts.country.toLowerCase() } : {}) })}`, { signal: AbortSignal.timeout(20_000) });
    if (!res.ok) throw new Error(`Google search ${res.status}`);
    const j = (await res.json()) as { items?: { title?: string; link?: string; snippet?: string }[] };
    return (j.items ?? []).flatMap((r) => (r.link ? [{ title: r.title ?? "", url: r.link, snippet: r.snippet ?? "" }] : []));
  }
  throw new Error("No web search key. Set SERPER_API_KEY, or GOOGLE_CSE_API_KEY and GOOGLE_CSE_ID.");
}

export type MapPlace = { name: string; address: string | null; phone: string | null; website: string | null; lat: number | null; lon: number | null; category: string | null; cid: string };

/** Google Maps listings through Serper's official Maps endpoint (not scraped). Needs SERPER_API_KEY; returns [] without it. */
export async function mapsSearch(query: string, opts: { country?: string; num?: number } = {}): Promise<MapPlace[]> {
  if (!env.SERPER_API_KEY) return [];
  const res = await fetch("https://google.serper.dev/places", {
    method: "POST", headers: { "content-type": "application/json", "x-api-key": env.SERPER_API_KEY },
    body: JSON.stringify({ q: query, num: Math.min(20, opts.num ?? 20), ...(opts.country ? { gl: opts.country.toLowerCase() } : {}) }), signal: AbortSignal.timeout(25_000),
  });
  if (!res.ok) throw new Error(`Serper Maps ${res.status}`);
  const j = (await res.json()) as { places?: { title?: string; address?: string; phoneNumber?: string; website?: string; latitude?: number; longitude?: number; category?: string; cid?: string }[] };
  return (j.places ?? []).flatMap((p) => (p.title && p.cid ? [{ name: p.title, address: p.address ?? null, phone: p.phoneNumber ?? null, website: p.website ?? null, lat: p.latitude ?? null, lon: p.longitude ?? null, category: p.category ?? null, cid: String(p.cid) }] : []));
}
