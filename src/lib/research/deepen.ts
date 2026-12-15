import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { features } from "@/lib/core/env";
import { tierOf } from "@/lib/billing/access";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { wikidataSupports } from "@/lib/discovery/wikidata";

/** Most companies one background search collects for a paid user. */
export const BACKGROUND_MAX = 300;

/**
 * Runs in the worker after a paid user's first pass. Looks for more companies with different queries (a wider pass of the same audience),
 * and each new company is analysed the same way as the first ones: website → people, emails, phone numbers → public databases → LinkedIn and social results.
 */
export async function deepenPaid(ws: string, companyId: string) {
  if ((await tierOf(ws)) !== "paid") return; // large searches: signed-up users with prepaid balance only
  const total = async () => Number((await db.select({ n: sql<number>`count(*)` }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.workspaceId, ws), eq(schema.discoveredCompanies.companyId, companyId))))[0].n);
  const briefs = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.workspaceId, ws), eq(schema.leadBriefs.companyId, companyId), eq(schema.leadBriefs.archived, false)));
  for (const b of briefs) await db.update(schema.leadBriefs).set({ dailyLeadTarget: 30 }).where(eq(schema.leadBriefs.id, b.id));
  for (const b of briefs) {
    const providers = ["osm", ...(wikidataSupports(b.targetIndustry) ? ["wikidata"] : []), ...(features.webSearch() ? ["serper"] : []), ...(features.geoapify() ? ["geoapify"] : [])] as ("osm" | "wikidata" | "serper" | "geoapify")[];
    for (const provider of providers) {
      if ((await total()) >= BACKGROUND_MAX) return;
      try {
        const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: b.id, kind: "brief", provider, actor: { type: "system" } });
        if (job.status === "pending") await executeJob(job.id);
      } catch (e) { console.error("[deepen]", provider, (e as Error).message.slice(0, 120)); }
    }
  }
}
