import { and, desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/**
 * What a workspace has taught the search by rating leads. It is not model training: nothing is fine-tuned.
 * Ratings are used in two plain ways: companies rated "bad" are never saved again (by website), and recent good and bad examples
 * are shown to the relevance check so it judges look-alikes the way this user would.
 */
export async function learned(ws: string, companyId: string) {
  const rows = await db.select().from(schema.leadFeedback).where(and(eq(schema.leadFeedback.workspaceId, ws), eq(schema.leadFeedback.companyId, companyId))).orderBy(desc(schema.leadFeedback.createdAt)).limit(60);
  const badDomains = new Set(rows.filter((r) => r.verdict === "bad" && r.domain).map((r) => r.domain as string));
  const good = rows.filter((r) => r.verdict === "good").slice(0, 8).map((r) => r.name);
  const bad = rows.filter((r) => r.verdict === "bad").slice(0, 8).map((r) => `${r.name}${r.reason ? ` (${r.reason})` : ""}`);
  const hint = [good.length ? `The user liked leads such as: ${good.join("; ")}.` : "", bad.length ? `The user rejected leads such as: ${bad.join("; ")}. Reject similar ones.` : ""].filter(Boolean).join(" ");
  return { badDomains, hint };
}
