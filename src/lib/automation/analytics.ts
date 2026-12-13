import { and, eq, gte, lt, sql, inArray, ne } from "drizzle-orm";
import { db, schema } from "@/lib/db";

/**
 * Every figure here is a COUNT over stored events. Simulated (dry-run) sends and demo leads
 * are excluded so rehearsals can't inflate real performance.
 */
export type Range = { from: Date; to: Date };
export const lastDays = (n: number): Range => ({ from: new Date(Date.now() - n * 86_400_000), to: new Date() });

const count = async (q: Promise<{ n: number }[]>) => Number((await q)[0]?.n ?? 0);
const E = schema.emailMessages;
const L = schema.discoveredCompanies;

export async function metrics(ws: string, r: Range, companyId?: string) {
  const dc = and(eq(L.workspaceId, ws), eq(L.isDemo, false), gte(L.firstDiscoveredAt, r.from), lt(L.firstDiscoveredAt, r.to), companyId ? eq(L.companyId, companyId) : undefined);
  const discovered = await count(db.select({ n: sql<number>`count(*)` }).from(L).where(dc));
  const qualified = await count(db.select({ n: sql<number>`count(*)` }).from(L).where(and(dc, eq(L.status, "qualified"))));
  const analyzed = await count(db.select({ n: sql<number>`count(*)` }).from(L).where(and(dc, ne(L.status, "new"))));

  const campIds = companyId ? db.select({ id: schema.campaignLeads.id }).from(schema.campaignLeads).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId)).where(eq(schema.campaigns.companyId, companyId)) : null;
  const out = and(eq(E.workspaceId, ws), eq(E.direction, "outbound"), gte(E.sentAt, r.from), lt(E.sentAt, r.to), campIds ? inArray(E.campaignLeadId, campIds) : undefined);
  const sent = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(out, eq(E.status, "sent"))));
  const bounced = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(eq(E.workspaceId, ws), eq(E.direction, "outbound"), eq(E.status, "bounced"), gte(E.createdAt, r.from), lt(E.createdAt, r.to), campIds ? inArray(E.campaignLeadId, campIds) : undefined)));
  const failed = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(eq(E.workspaceId, ws), eq(E.status, "failed"), gte(E.createdAt, r.from), lt(E.createdAt, r.to), campIds ? inArray(E.campaignLeadId, campIds) : undefined)));

  const R = schema.replies;
  const convScope = companyId ? and(eq(schema.conversations.companyId, companyId)) : undefined;
  const reps = await db.select({ cls: R.classification, n: sql<number>`count(*)` }).from(R).innerJoin(schema.conversations, eq(schema.conversations.id, R.conversationId))
    .where(and(eq(R.workspaceId, ws), gte(R.receivedAt, r.from), lt(R.receivedAt, r.to), convScope, sql`exists (select 1 from ${E} o where o.conversation_id = ${R.conversationId} and o.direction='outbound' and o.status='sent')`)).groupBy(R.classification);
  const by = Object.fromEntries(reps.map((x) => [x.cls, Number(x.n)])) as Record<string, number>;
  const replies = Object.entries(by).filter(([k]) => !["out_of_office", "unsubscribe"].includes(k)).reduce((a, [, v]) => a + v, 0);
  const positive = (by.interested ?? 0) + (by.meeting_request ?? 0);
  const delivered = Math.max(0, sent - bounced);
  const errorsRow = await count(db.select({ n: sql<number>`count(*)` }).from(L).where(and(dc, eq(L.status, "error"))));
  return { discovered, analyzed, qualified, sent, bounced, failed, delivered, replies, positive, meetings: by.meeting_request ?? 0, interested: by.interested ?? 0, unsubscribes: by.unsubscribe ?? 0, replyBreakdown: by, leadErrors: errorsRow };
}

/** Per-day series from stored rows (UTC days). */
export async function dailySeries(ws: string, days: number, companyId?: string) {
  const from = new Date(Date.now() - (days - 1) * 86_400_000);
  from.setUTCHours(0, 0, 0, 0);
  const rows = await db.select({ d: sql<string>`strftime('%Y-%m-%d', ${L.firstDiscoveredAt}/1000, 'unixepoch')`, n: sql<number>`count(*)`, q: sql<number>`sum(case when ${L.status}='qualified' then 1 else 0 end)` })
    .from(L).where(and(eq(L.workspaceId, ws), eq(L.isDemo, false), gte(L.firstDiscoveredAt, from), companyId ? eq(L.companyId, companyId) : undefined)).groupBy(sql`1`);
  const sent = await db.select({ d: sql<string>`strftime('%Y-%m-%d', ${E.sentAt}/1000, 'unixepoch')`, n: sql<number>`count(*)` }).from(E).where(and(eq(E.workspaceId, ws), eq(E.direction, "outbound"), eq(E.status, "sent"), gte(E.sentAt, from))).groupBy(sql`1`);
  const rep = await db.select({ d: sql<string>`strftime('%Y-%m-%d', ${schema.replies.receivedAt}/1000, 'unixepoch')`, n: sql<number>`count(*)` }).from(schema.replies).where(and(eq(schema.replies.workspaceId, ws), gte(schema.replies.receivedAt, from))).groupBy(sql`1`);
  const m = (a: { d: string; n: number }[]) => new Map(a.map((x) => [x.d, Number(x.n)]));
  const dm = m(rows), sm = m(sent), rm = m(rep), qm = new Map(rows.map((x) => [x.d, Number(x.q ?? 0)]));
  return Array.from({ length: days }, (_, i) => {
    const d = new Date(from.getTime() + i * 86_400_000).toISOString().slice(0, 10);
    return { date: d, discovered: dm.get(d) ?? 0, qualified: qm.get(d) ?? 0, sent: sm.get(d) ?? 0, replies: rm.get(d) ?? 0 };
  });
}

export async function campaignPerformance(ws: string) {
  const camps = await db.select().from(schema.campaigns).where(eq(schema.campaigns.workspaceId, ws));
  const out = [];
  for (const c of camps) {
    const ids = db.select({ id: schema.campaignLeads.id }).from(schema.campaignLeads).where(eq(schema.campaignLeads.campaignId, c.id));
    const sent = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(inArray(E.campaignLeadId, ids), eq(E.direction, "outbound"), eq(E.status, "sent"))));
    const simulated = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(inArray(E.campaignLeadId, ids), eq(E.status, "simulated"))));
    const bounced = await count(db.select({ n: sql<number>`count(*)` }).from(E).where(and(inArray(E.campaignLeadId, ids), eq(E.status, "bounced"))));
    const replied = await count(db.select({ n: sql<number>`count(*)` }).from(schema.campaignLeads).where(and(eq(schema.campaignLeads.campaignId, c.id), eq(schema.campaignLeads.status, "replied"))));
    const leads = await count(db.select({ n: sql<number>`count(*)` }).from(schema.campaignLeads).where(eq(schema.campaignLeads.campaignId, c.id)));
    out.push({ id: c.id, name: c.name, status: c.status, companyId: c.companyId, leads, sent, simulated, bounced, replied });
  }
  return out;
}
