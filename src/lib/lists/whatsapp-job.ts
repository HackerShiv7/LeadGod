import { and, eq, inArray, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { enqueue } from "@/lib/jobs/queue";
import { batchPeople } from "./batch";
import { deliverWhatsApp } from "@/lib/whatsapp/bulk";

const CHUNK = { careful: 30, fast: 200 };
const live = (ws: string, batch: string) => and(eq(schema.scheduledJobs.workspaceId, ws), eq(schema.scheduledJobs.type, "whatsapp.list"), inArray(schema.scheduledJobs.status, ["pending", "running"]), sql`json_extract(${schema.scheduledJobs.payload}, '$.batch') = ${batch}`);

export async function whatsappRunning(ws: string, batch: string) {
  const [j] = await db.select({ id: schema.scheduledJobs.id }).from(schema.scheduledJobs).where(live(ws, batch)).limit(1);
  return Boolean(j);
}

/** Sends one slice of the list, then queues the next slice. Short slices keep each job well inside the worker's lock time. */
export async function runWhatsAppListChunk(ws: string, p: { batch: string; p1: string; p2: string; offset: number; speed?: "careful" | "fast" }) {
  const phones = (await batchPeople(ws, p.batch)).filter((r) => r.lead.phone).map((r) => r.lead);
  const speed = p.speed === "fast" ? "fast" : "careful", size = CHUNK[speed];
  const slice = phones.slice(p.offset, p.offset + size);
  if (!slice.length) return;
  const out = await deliverWhatsApp({ ws, leads: slice, p1: p.p1, p2: p.p2, demo: "", speed });
  const next = p.offset + size;
  if (!out.broke && next < phones.length) await enqueue("whatsapp.list", { ...p, offset: next }, { workspaceId: ws, key: `walist:${p.batch}:${next}:${Date.now()}`, maxAttempts: 1 });
}

export async function whatsappProgress(ws: string, batch: string) {
  const ids = (await batchPeople(ws, batch)).map((r) => r.lead.id);
  const rows = ids.length ? await db.select({ s: schema.whatsappMessages.status }).from(schema.whatsappMessages).where(and(eq(schema.whatsappMessages.workspaceId, ws), inArray(schema.whatsappMessages.discoveredCompanyId, ids))) : [];
  return { running: await whatsappRunning(ws, batch), sent: rows.filter((r) => r.s === "sent").length, failed: rows.filter((r) => r.s === "failed").length };
}
