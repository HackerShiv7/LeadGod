"use server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { run, str } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";

/** Rate a lead good or bad. Rejected companies are not saved again in later searches, and the examples guide the relevance check. */
export async function rateLead(fd: FormData) {
  return run("/app/pipeline", async ({ ws, session }) => {
    requireAccount(session);
    const verdict = str(fd, "verdict") === "good" ? "good" : "bad";
    const [l] = await db.select().from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.id, str(fd, "id")), eq(schema.discoveredCompanies.workspaceId, ws)));
    if (!l) throw new Error("Lead not found.");
    await db.delete(schema.leadFeedback).where(and(eq(schema.leadFeedback.workspaceId, ws), eq(schema.leadFeedback.discoveredCompanyId, l.id)));
    await db.insert(schema.leadFeedback).values({ workspaceId: ws, companyId: l.companyId, discoveredCompanyId: l.id, name: l.name, domain: l.domain, verdict, reason: str(fd, "reason").slice(0, 120) || null });
    await audit(ws, { type: "user", id: session.user.id }, "lead.rated", { type: "discovered_company", id: l.id }, { verdict });
    return { msg: verdict === "good" ? "Marked as a good lead. Similar ones are favoured." : "Marked as a bad lead. It will not be saved again." };
  });
}
