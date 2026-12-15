import { and, eq, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { features } from "@/lib/core/env";
import { createDiscoveryJob, executeJob } from "@/lib/discovery/run";
import { wikidataSupports } from "@/lib/discovery/wikidata";

/** The demo shows 30, but the search keeps going for a while so the live totals grow. This is the most one demo workspace may collect. */
export const GUEST_BACKGROUND_MAX = 120;

/**
 * Runs in the worker after a demo visitor's first pass. Looks for more companies with different queries (a wider pass of the same audience),
 * and each new company is analysed the same way as the first ones: website → people, emails, phone numbers → public databases → LinkedIn and social results.
 */
export async function deepenGuest(ws: string, companyId: string) {
  const [who] = await db.select({ g: schema.users.isGuest }).from(schema.memberships).innerJoin(schema.users, eq(schema.users.id, schema.memberships.userId)).where(eq(schema.memberships.workspaceId, ws)).limit(1);
  if (!who?.g) return; // signed-up users run their own searches
  const total = async () => Number((await db.select({ n: sql<number>`count(*)` }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.workspaceId, ws), eq(schema.discoveredCompanies.companyId, companyId))))[0].n);
  const briefs = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.workspaceId, ws), eq(schema.leadBriefs.companyId, companyId), eq(schema.leadBriefs.archived, false)));
  for (const b of briefs) await db.update(schema.leadBriefs).set({ dailyLeadTarget: 20 }).where(eq(schema.leadBriefs.id, b.id));
  for (const b of briefs) {
    const providers = ["osm", ...(wikidataSupports(b.targetIndustry) ? ["wikidata"] : []), ...(features.webSearch() ? ["serper"] : [])] as ("osm" | "wikidata" | "serper")[];
    for (const provider of providers) {
      if ((await total()) >= GUEST_BACKGROUND_MAX) return;
      try {
        const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: b.id, kind: "brief", provider, actor: { type: "system" } });
        if (job.status === "pending") await executeJob(job.id);
      } catch (e) { console.error("[deepen]", provider, (e as Error).message.slice(0, 120)); }
    }
  }
}
