import "server-only";
import { desc, eq, and, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { PREVIEW } from "./preview-gate";

/** Ids of the leads a guest may open in full: the same order the Leads page uses, first PREVIEW.open only. */
export async function openLeadIds(ws: string, companyId: string): Promise<Set<string>> {
  const L = schema.discoveredCompanies;
  const rows = await db.select({ id: L.id }).from(L).where(and(eq(L.workspaceId, ws), eq(L.companyId, companyId)))
    .orderBy(desc(sql`coalesce(${L.fitScore}, 0)`), desc(L.firstDiscoveredAt)).limit(PREVIEW.open);
  return new Set(rows.map((r) => r.id));
}
