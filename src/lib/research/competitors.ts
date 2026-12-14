import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import { placeLadder, type Rung } from "@/lib/discovery/geo";
import { webSearch, type WebHit } from "@/lib/discovery/websearch";
import { domainOf } from "@/lib/utils";

export type Competitor = { name: string; domain: string; url: string; scope: Rung["scope"]; place: string };
export type CompetitorSearch = { competitors: Competitor[]; perPlace: { scope: Rung["scope"]; place: string; found: number }[]; queries: number; note?: string };

/** Sites that rank for any keyword but are not themselves a competitor. */
const NOT_COMPETITORS = /(^|\.)(wikipedia|linkedin|facebook|instagram|twitter|x|youtube|tiktok|pinterest|reddit|quora|medium|substack|amazon|ebay|alibaba|indeed|glassdoor|ziprecruiter|crunchbase|g2|capterra|trustpilot|clutch|yelp|tripadvisor|yellowpages|bbb|mapquest|forbes|inc|entrepreneur|techcrunch|nytimes|bloomberg|github|stackoverflow|udemy|coursera|apple|google|microsoft|bing|zoominfo|owler|similarweb|sortlist|goodfirms|designrush|upwork|fiverr|wikihow|gov|edu)\.[a-z.]+$/i;
/** Result pages that list businesses rather than being one. */
const LISTICLE = /^\s*(the\s+)?(top\s+)?\d+\s|\b(best|top)\s+\d+|\blist of\b|\bdirectory\b|\bcompared\b|\balternatives\b|\bvs\.?\b|\breviews?\b/i;

const nameOf = (h: WebHit, domain: string) => {
  const t = h.title.split(/\s[-|–—:·]\s/)[0].trim();
  return (t.length >= 3 && t.length <= 50 ? t : domain.replace(/\.[a-z.]+$/, "")).slice(0, 50);
};

const keepSchema = z.object({ keep: z.array(z.string()).max(40) });

/**
 * Companies do not name their competitors on their own site, so ask Google instead: the seller's keywords, searched
 * in the seller's city first, then its state, then its country, until 20 are found. Needs a web search key.
 */
export async function findCompetitors(opts: { keywords: string[]; location: string; ownDomain: string; sellerSummary: string; target?: number }): Promise<CompetitorSearch> {
  const target = opts.target ?? 20;
  const kws = opts.keywords.map((k) => k.trim()).filter(Boolean).slice(0, 3);
  if (!kws.length) return { competitors: [], perPlace: [], queries: 0, note: "No keywords to search with." };
  let rungs: Rung[] = [];
  try { if (opts.location) rungs = await placeLadder(opts.location); } catch { /* search without a place below */ }
  if (!rungs.length) rungs = [{ scope: "country", label: "" }];

  const found = new Map<string, Competitor>();
  const perPlace: CompetitorSearch["perPlace"] = [];
  let queries = 0;
  for (const r of rungs) {
    if (found.size >= target) break;
    let added = 0;
    for (const k of kws) {
      if (found.size >= target) break;
      let hits: WebHit[] = [];
      try { queries++; hits = await webSearch(r.label ? `${k} company in ${r.label}` : `${k} company`, { country: r.countryCode }); }
      catch (e) { if (!found.size && !added) return { competitors: [], perPlace, queries, note: (e as Error).message }; continue; }
      for (const h of hits) {
        const d = domainOf(h.url);
        if (!d || d === opts.ownDomain || found.has(d) || NOT_COMPETITORS.test(d) || LISTICLE.test(h.title)) continue;
        found.set(d, { name: nameOf(h, d), domain: d, url: `https://${d}`, scope: r.scope, place: r.label });
        added++;
      }
    }
    perPlace.push({ scope: r.scope, place: r.label || "anywhere", found: added });
  }

  let list = [...found.values()];
  // With an AI key, drop results that are clearly not rivals (media, tools, unrelated shops).
  if (aiEnabled() && list.length > 5) {
    try {
      const { data } = await generateJson({
        name: "competitor_filter", schema: keepSchema, temperature: 0,
        system: "You filter web search results. Keep only domains that are plausible direct competitors of the seller (they sell a similar product or service). Drop news sites, directories, marketplaces, tools and unrelated businesses. Return the kept domains exactly as given.",
        user: `Seller: ${opts.sellerSummary}\n\n${untrusted("search results", list.map((c) => `${c.domain} | ${c.name}`).join("\n"), 4000)}`,
      });
      const keep = new Set(data.keep.map((x) => x.toLowerCase()));
      const filtered = list.filter((c) => keep.has(c.domain));
      if (filtered.length >= 3) list = filtered;
    } catch { /* keep the unfiltered list */ }
  }
  return { competitors: list.slice(0, target), perPlace, queries };
}
