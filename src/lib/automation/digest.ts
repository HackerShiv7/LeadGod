import { and, desc, eq, gte, sql } from "drizzle-orm";
import nodemailer from "nodemailer";
import { db, schema } from "@/lib/db";
import { env, features } from "@/lib/core/env";
import { metrics, type Range } from "./analytics";
import { localParts } from "@/lib/sending/window";

const dayRange = (): Range => ({ from: new Date(Date.now() - 86_400_000), to: new Date() });

export async function buildCompanyDigest(ws: string, companyId: string) {
  const r = dayRange();
  const m = await metrics(ws, r, companyId);
  const added = Number((await db.select({ n: sql<number>`count(*)` }).from(schema.campaignLeads).innerJoin(schema.campaigns, eq(schema.campaigns.id, schema.campaignLeads.campaignId)).where(and(eq(schema.campaigns.companyId, companyId), eq(schema.campaignLeads.addedBy, "autopilot"), gte(schema.campaignLeads.createdAt, r.from))))[0]?.n ?? 0);
  const updated = Number((await db.select({ n: sql<number>`count(*)` }).from(schema.campaigns).where(and(eq(schema.campaigns.companyId, companyId), gte(schema.campaigns.updatedAt, r.from))))[0]?.n ?? 0);
  const issues = await db.select({ message: schema.activityLogs.message, at: schema.activityLogs.createdAt }).from(schema.activityLogs)
    .where(and(eq(schema.activityLogs.companyId, companyId), gte(schema.activityLogs.createdAt, r.from), sql`(${schema.activityLogs.type} like '%error%' or ${schema.activityLogs.type} like 'send.blocked' or ${schema.activityLogs.type} like '%failed%')`)).orderBy(desc(schema.activityLogs.createdAt)).limit(10);
  const failedJobs = await db.select({ error: schema.discoveryJobs.error }).from(schema.discoveryJobs).where(and(eq(schema.discoveryJobs.companyId, companyId), eq(schema.discoveryJobs.status, "failed"), gte(schema.discoveryJobs.createdAt, r.from)));
  return { leadsDiscovered: m.discovered, leadsQualified: m.qualified, leadsAdded: added, campaignsUpdated: updated, emailsSent: m.sent, errors: [...issues.map((i) => i.message), ...failedJobs.map((j) => `Discovery failed: ${j.error}`)] };
}

export async function buildGlobalDigest(ws: string) {
  const m = await metrics(ws, dayRange());
  return { totalLeadsDiscovered: m.discovered, emailsSent: m.sent, delivered: m.delivered, bounced: m.bounced, replies: m.replies, interestedLeads: m.interested, meetings: m.meetings, unsubscribes: m.unsubscribes };
}

const html = (title: string, rows: [string, string | number][], errors: string[]) =>
  `<div style="font-family:system-ui,sans-serif;max-width:520px"><h2>${title}</h2><table style="width:100%;border-collapse:collapse">${rows.map(([k, v]) => `<tr><td style="padding:6px 0;border-bottom:1px solid #eee;color:#555">${k}</td><td style="padding:6px 0;border-bottom:1px solid #eee;text-align:right"><b>${v}</b></td></tr>`).join("")}</table>${errors.length ? `<h3>Needs attention</h3><ul>${errors.map((e) => `<li>${e.replace(/</g, "&lt;")}</li>`).join("")}</ul>` : ""}<p style="color:#888;font-size:12px">Figures come from stored events only. Demo and simulated activity is excluded.</p></div>`;

export async function saveAndSendDigest(ws: string, kind: "company" | "global", companyId: string | null, to: string | null, tz = "America/New_York") {
  const date = localParts(new Date(), tz).date;
  const data = kind === "company" ? await buildCompanyDigest(ws, companyId!) : await buildGlobalDigest(ws);
  const [existing] = await db.select().from(schema.dailyDigests).where(and(eq(schema.dailyDigests.workspaceId, ws), eq(schema.dailyDigests.kind, kind), eq(schema.dailyDigests.date, date), companyId ? eq(schema.dailyDigests.companyId, companyId) : sql`${schema.dailyDigests.companyId} is null`));
  const [row] = existing
    ? await db.update(schema.dailyDigests).set({ data }).where(eq(schema.dailyDigests.id, existing.id)).returning()
    : await db.insert(schema.dailyDigests).values({ workspaceId: ws, companyId, kind, date, data }).returning();
  if (to && features.digestMail() && !row.sentAt) {
    try {
      const t = nodemailer.createTransport(env.DIGEST_SMTP_URL!);
      const d = data as Record<string, unknown>;
      const rows = Object.entries(d).filter(([k]) => k !== "errors").map(([k, v]) => [k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase()), v as number] as [string, number]);
      await t.sendMail({ from: env.DIGEST_FROM ?? to, to, subject: `${kind === "company" ? "Autopilot" : "Discovery"} digest · ${date}`, html: html(`${kind === "company" ? "Autopilot" : "Global discovery"} digest · ${date}`, rows, (d.errors as string[]) ?? []) });
      await db.update(schema.dailyDigests).set({ sentTo: to, sentAt: new Date(), sendError: null }).where(eq(schema.dailyDigests.id, row.id));
    } catch (e) {
      await db.update(schema.dailyDigests).set({ sendError: (e as Error).message.slice(0, 300) }).where(eq(schema.dailyDigests.id, row.id));
    }
  }
  return row;
}
