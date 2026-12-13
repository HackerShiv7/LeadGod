import { env } from "@/lib/core/env";
import type { Candidate } from "./types";
import { geocode } from "./osm";

/**
 * Wikidata: a free, open database of millions of organisations (universities, hospitals, banks,
 * software companies, hotels...). It complements OpenStreetMap: OSM knows every local shop and clinic,
 * Wikidata knows the larger and better-documented institutions, often with their official website.
 * Facts are CC0. We only keep entries that have an official website, and record the Wikidata page as the source.
 */
const CLASSES: [RegExp, string[]][] = [
  [/college|universit|institute|polytechnic|academy/i, ["Q3918", "Q189004"]], // university, college
  [/\bschools?\b/i, ["Q3914"]],
  [/hospital|medical cent|clinic/i, ["Q16917"]],
  [/software|\bit (company|services)/i, ["Q1058914"]],
  [/\bbank/i, ["Q22687"]],
  [/hotel/i, ["Q27686"]],
  [/law firm/i, ["Q613142"]],
];

export const wikidataClasses = (industry: string) => CLASSES.find(([re]) => re.test(industry))?.[1] ?? [];
export const wikidataSupports = (industry: string) => wikidataClasses(industry).length > 0;

export async function searchWikidata(opts: { industry: string; location: string; limit: number }): Promise<Candidate[]> {
  const classes = wikidataClasses(opts.industry);
  if (!classes.length) throw new Error(`Wikidata has no category for "${opts.industry}".`);
  const geo = await geocode(opts.location);
  if (!geo) throw new Error(`Could not find "${opts.location}".`);
  const [s, w, n, e] = geo.bbox;
  // Wikidata is sparser than OpenStreetMap, so look at a wider area (about 60 km around the place).
  const lat = (s + n) / 2, lon = (w + e) / 2;
  const q = `SELECT ?item ?itemLabel ?website ?coord ?cityLabel WHERE {
  SERVICE wikibase:box { ?item wdt:P625 ?coord . bd:serviceParam wikibase:cornerSouthWest "Point(${lon - 0.7} ${lat - 0.6})"^^geo:wktLiteral . bd:serviceParam wikibase:cornerNorthEast "Point(${lon + 0.7} ${lat + 0.6})"^^geo:wktLiteral . }
  VALUES ?class { ${classes.map((c) => `wd:${c}`).join(" ")} }
  ?item wdt:P31/wdt:P279* ?class . ?item wdt:P856 ?website .
  OPTIONAL { ?item wdt:P131 ?city . }
  SERVICE wikibase:label { bd:serviceParam wikibase:language "en". }
} LIMIT ${opts.limit * 4}`;
  const res = await fetch(`${env.WIKIDATA_URL}?${new URLSearchParams({ format: "json", query: q })}`, {
    headers: { "user-agent": env.HTTP_USER_AGENT, accept: "application/sparql-results+json" }, signal: AbortSignal.timeout(60_000),
  });
  if (!res.ok) throw new Error(`Wikidata ${res.status}`);
  const data = (await res.json()) as { results: { bindings: Record<string, { value: string }>[] } };
  const seen = new Set<string>();
  const out: Candidate[] = [];
  for (const b of data.results.bindings) {
    const id = b.item.value.split("/").pop()!;
    const name = b.itemLabel?.value;
    if (seen.has(id) || !name || /^Q\d+$/.test(name)) continue; // rows repeat per website/city; unlabelled items have no English name
    seen.add(id);
    const m = b.coord?.value.match(/Point\(([-\d.]+) ([-\d.]+)\)/);
    out.push({ name, website: b.website.value, city: b.cityLabel?.value && !/^Q\d+$/.test(b.cityLabel.value) ? b.cityLabel.value : null, lat: m ? Number(m[2]) : null, lon: m ? Number(m[1]) : null, industry: opts.industry, sourceRef: id, sourceUrl: `https://www.wikidata.org/wiki/${id}` });
    if (out.length >= opts.limit) break;
  }
  return out;
}
