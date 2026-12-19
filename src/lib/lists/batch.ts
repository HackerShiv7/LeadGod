import { and, eq, like } from "drizzle-orm";
import { randomBytes } from "node:crypto";
import { db, schema } from "@/lib/db";
import { isSuppressed } from "@/lib/campaigns/service";
import { verifyContact } from "@/lib/pipeline/process";
import type { Person } from "./parse";

export const batchPrefix = (batch: string) => `b${batch}:`;
export const validBatch = (b: string) => /^[a-f0-9]{10}$/.test(b);

/** Saves an uploaded list as the user's own contacts, one batch. Nothing is sent. */
export async function saveBatch(ws: string, companyId: string, people: Person[]): Promise<{ batch: string; suppressed: number }> {
  const batch = randomBytes(5).toString("hex");
  let suppressed = 0;
  for (let i = 0; i < people.length; i++) {
    const p = people[i];
    const blocked = p.email ? await isSuppressed(ws, p.email) : false;
    if (blocked) suppressed++;
    const email = blocked ? null : p.email;
    if (!email && !p.phone) continue;
    const [lead] = await db.insert(schema.discoveredCompanies).values({ workspaceId: ws, companyId, name: p.name || email || p.phone!, phone: p.phone ? `+${p.phone}` : null, source: "import", sourceRef: `${batchPrefix(batch)}${i}`, status: "qualified", lastSeenAt: new Date() }).returning();
    if (!email) continue;
    const first = p.name.trim().split(/\s+/)[0] ?? "";
    const [c] = await db.insert(schema.contacts).values({ workspaceId: ws, discoveredCompanyId: lead.id, fullName: p.name || email, firstName: first, contactSource: "Uploaded by you", email, confidence: 1 }).returning();
    await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: lead.id, contactId: c.id, provider: "upload", field: "email_published", value: email, confidence: 1 });
  }
  return { batch, suppressed };
}

export async function batchPeople(ws: string, batch: string) {
  const L = schema.discoveredCompanies, C = schema.contacts;
  const rows = await db.select({ lead: L, contact: C }).from(L).leftJoin(C, eq(C.discoveredCompanyId, L.id)).where(and(eq(L.workspaceId, ws), like(L.sourceRef, `${batchPrefix(batch)}%`)));
  return rows.sort((a, b) => Number(a.lead.sourceRef.split(":")[1]) - Number(b.lead.sourceRef.split(":")[1]));
}

/** Checks every uploaded address, a few at a time, so the page can show which ones are safe to send to. */
export async function verifyBatch(ws: string, batch: string) {
  const todo = (await batchPeople(ws, batch)).filter((r) => r.contact?.email && r.contact.emailStatus === "UNKNOWN").map((r) => r.contact!.id);
  for (let i = 0; i < todo.length; i += 4) await Promise.all(todo.slice(i, i + 4).map((id) => verifyContact(id).catch(() => null)));
}
