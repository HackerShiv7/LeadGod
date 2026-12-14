import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import type { schema } from "@/lib/db";
import { tagsForIndustry } from "./osm";
import { placeLadder } from "./geo";
import type { PlannedQuery } from "./types";

type Profile = typeof schema.companyProfiles.$inferSelect;
type Brief = typeof schema.leadBriefs.$inferSelect;
type Company = typeof schema.companies.$inferSelect;

const aiSchema = z.object({
  queries: z.array(z.object({ industry: z.string(), location: z.string(), exaQuery: z.string(), rationale: z.string() })).min(1).max(5),
});

/** Turn company context (+ optional brief) into concrete provider queries. */
export async function planQueries(opts: {
  company: Company; profile: Profile; brief: Brief | null; provider: PlannedQuery["provider"]; exploration?: boolean; avoid?: string[];
}): Promise<PlannedQuery[]> {
  const { company, profile, brief, provider } = opts;
  const loc = brief?.targetLocation || profile.targetRegions[0] || profile.targetCountries[0] || "";
  const industry = brief?.targetIndustry || profile.targetIndustries[0] || "";

  // A brief that names its business type must search for that type only. Letting a model plan from the whole company profile once put dental clinics inside a salon campaign.
  const exactBrief = Boolean(brief?.targetIndustry && brief?.targetLocation);
  if (aiEnabled() && !exactBrief) {
    try {
      const { data } = await generateJson({
        name: "discovery_queries",
        system: "You plan lead-discovery searches for a B2B seller. Produce up to 4 distinct searches. `industry` must be a plain business type (e.g. 'dental clinic'). `location` must be a real place name. `exaQuery` is a natural-language web search for company websites.",
        user: [
          `Seller: ${company.name} (${company.website})`,
          `Offers: ${profile.productsServices}\nICP: ${profile.idealCustomerProfile}\nIndustries: ${profile.targetIndustries.join(", ")}\nExcluded: ${profile.excludedIndustries.join(", ")}`,
          brief ? `Brief: ${untrusted("brief", brief.description)}\nLocation: ${brief.targetLocation}\nIndustry: ${brief.targetIndustry}\nSize: ${brief.companySize}` : "Exploration mode: no active brief. Propose fresh angles that fit the ICP.",
          opts.avoid?.length ? `Already searched (do not repeat): ${opts.avoid.join(" | ")}` : "",
        ].join("\n\n"),
        schema: aiSchema,
      });
      return data.queries.map((q) => ({
        provider,
        query: provider === "exa" ? q.exaQuery : `${q.industry} in ${q.location}`,
        params: { industry: q.industry, location: q.location },
        rationale: q.rationale,
        generatedBy: "ai" as const,
      }));
    } catch {
      /* fall through to template */
    }
  }

  const industries = industry ? [industry] : profile.targetIndustries.length ? profile.targetIndustries : [];
  let locations = loc ? [loc] : profile.targetRegions.length ? profile.targetRegions : profile.targetCountries;
  // Web search has no "widen if short" step (every search is paid and approved up front), so plan the whole ladder now:
  // the place itself, then its state, its country and its continent.
  if (provider === "exa" && locations.length === 1 && locations[0]) {
    try { const ladder = await placeLadder(locations[0], { continent: true }); if (ladder.length) locations = [...ladder.map((r) => (r.scope === "city" ? locations[0] : r.label)), "the world"]; } catch { /* keep the single place */ }
  }
  const out: PlannedQuery[] = [];
  const avoid = new Set((opts.avoid ?? []).map((s) => s.toLowerCase()));
  for (const ind of industries) {
    for (const l of locations.length ? locations : [""]) {
      const query = `${ind}${l ? ` in ${l}` : ""}`;
      if (avoid.has(query.toLowerCase())) continue;
      out.push({
        provider,
        query: provider === "exa" ? `${ind} companies${l ? ` in ${l}` : ""} ${brief?.leadRequirements ?? ""}`.trim() : query,
        params: { industry: ind, location: l },
        rationale: brief ? `From brief "${brief.name}".` : `Exploration from the company profile (target industry: ${ind}).`,
        generatedBy: "template",
      });
    }
  }
  return out.slice(0, provider === "exa" ? 5 : 4);
}

/** True when OSM has a category for this industry text. */
export const osmSupports = (industry: string) => tagsForIndustry(industry).length > 0;
