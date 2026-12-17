import { features } from "@/lib/core/env";
import { mapsSearch, webSearch } from "./websearch";
import { placeLadder } from "./geo";
import type { Candidate } from "./types";

/** Sites that list or discuss businesses but are not the business itself. LinkedIn is never used. */
const NOT_A_BUSINESS = /(^|\.)(linkedin|facebook|instagram|twitter|x|youtube|pinterest|wikipedia|quora|reddit|medium|indeed|naukri|glassdoor|justdial|sulekha|indiamart|tripadvisor|yelp|collegedunia|shiksha|careers360|collegedekho|getmyuni|99acres|zaubacorp|tofler|crunchbase|amazon|flipkart|olx|maps\.google|google|bing|yahoo|apple|play\.google)\./i;

const host = (u: string) => { try { return new URL(u).hostname.replace(/^www\./, "").toLowerCase(); } catch { return ""; } };
const cleanName = (t: string, h: string) => (t.split(/\s[-|–—:·]\s/)[0] || h).replace(/\s+/g, " ").trim().slice(0, 90);

/**
 * Finds organisations through Google results (an official API, never scraped), starting at the place given and widening
 * city → state → country. It complements the map databases: it finds institutions that are missing from them or listed without a website.
 */
export async function serperLadder(industry: string, location: string, limit: number, note: (s: string) => Promise<unknown>, known: ReadonlySet<string> = new Set()): Promise<Candidate[]> {
  if (!features.webSearch()) throw new Error("No web search key");
  let labels: { scope: string; label: string }[] = [];
  try { labels = (await placeLadder(location)).filter((r) => r.scope !== "continent").map((r) => ({ scope: r.scope, label: r.label })); } catch { /* use the plain ladder */ }
  if (!labels.length) labels = [{ scope: "city", label: location || "India" }, { scope: "country", label: "India" }];
  const out: Candidate[] = [];
  const seen = new Set<string>();
  for (const r of labels) {
    if (out.length >= limit) break;
    try {
      // Google Maps listings first (they carry phone, address and website), then ordinary Google results.
      const cc = (await placeLadder(location).catch(() => []))[0]?.countryCode;
      const places = await mapsSearch(`${industry} in ${r.label}`, { num: 20, country: cc }).catch(() => []);
      let nm = 0;
      for (const p of places) {
        const key = p.website ? host(p.website) : `cid${p.cid}`;
        if (!key || seen.has(key) || known.has(`maps/${p.cid}`) || out.length >= limit) continue;
        seen.add(key); nm++;
        out.push({ name: p.name.slice(0, 90), website: p.website ? new URL(p.website).origin : null, phone: p.phone, address: p.address, city: r.scope === "city" ? r.label : null, region: r.scope === "state" ? r.label : null, lat: p.lat, lon: p.lon, industry, description: p.category, sourceRef: `maps/${p.cid}`, sourceUrl: `https://www.google.com/maps?cid=${p.cid}` });
      }
      if (nm) await note(`Google Maps for ${r.scope} "${r.label}": ${nm} place(s) with phone numbers`);
      const hits = out.length >= limit ? [] : await webSearch(`${industry} in ${r.label}`, { num: 10 });
      let n = 0;
      for (const h of hits) {
        const hh = host(h.url);
        if (!hh || seen.has(hh) || known.has(hh) || NOT_A_BUSINESS.test(`${hh}.`) || out.length >= limit) continue;
        seen.add(hh); n++;
        out.push({ name: cleanName(h.title, hh), website: new URL(h.url).origin, city: r.scope === "city" ? r.label : null, region: r.scope === "state" ? r.label : null, description: h.snippet.slice(0, 240), sourceRef: hh, sourceUrl: h.url, industry });
      }
      await note(`Google results for ${r.scope} "${r.label}": ${n} organisation(s)`);
    } catch (e) { await note(`Google results for ${r.scope} "${r.label}": ${(e as Error).message.slice(0, 100)}`); }
  }
  return out;
}
