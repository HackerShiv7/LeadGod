import { env } from "@/lib/core/env";
import { domainOf } from "@/lib/utils";
import type { Candidate } from "./types";

export const exaCostCents = (searches: number) => Math.ceil(searches * env.EXA_COST_PER_SEARCH_CENTS);

const OBJECTIVE =
  "Find company homepages or about pages that match this lead brief. Rank a company's own website first, drop directories, job boards and news articles, and pull what the company does and where it operates.";

export async function searchExa(query: string, limit: number): Promise<Candidate[]> {
  if (!env.EXA_API_KEY) throw new Error("EXA_API_KEY is not set");
  const res = await fetch("https://api.exa.ai/search", {
    method: "POST",
    headers: { "content-type": "application/json", "x-api-key": env.EXA_API_KEY },
    body: JSON.stringify({ query, objective: OBJECTIVE, numResults: limit, type: "auto", category: "company", contents: { highlights: true } }),
    signal: AbortSignal.timeout(45_000),
  });
  if (!res.ok) throw new Error(`Exa ${res.status}: ${(await res.text().catch(() => "")).slice(0, 200)}`);
  const body = (await res.json()) as { results?: { id?: string; url: string; title?: string; highlights?: string[] }[] };
  return (body.results ?? []).flatMap((r) => {
    const d = domainOf(r.url);
    if (!d) return [];
    return [{ name: (r.title ?? d).slice(0, 120), website: `https://${d}`, description: r.highlights?.join(" ").slice(0, 400) || null, sourceRef: d, sourceUrl: r.url }];
  });
}
