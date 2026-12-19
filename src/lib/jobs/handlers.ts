import { and, eq, inArray } from "drizzle-orm";
import { resumeStaleRuns } from "@/lib/research/agents";
import { db, schema } from "@/lib/db";
import { enqueue, type JobType } from "./queue";
import { executeJob, createDiscoveryJob } from "@/lib/discovery/run";
import { deepenPaid } from "@/lib/research/deepen";
import { runWhatsAppListChunk } from "@/lib/lists/whatsapp-job";
import { sendTick } from "@/lib/sending/queue";
import { syncAccount } from "@/lib/replies/sync";
import { runAutopilot } from "@/lib/automation/autopilot";
import { saveAndSendDigest } from "@/lib/automation/digest";
import { localParts } from "@/lib/sending/window";

type Job = typeof schema.scheduledJobs.$inferSelect;

export async function handleJob(job: Job) {
  const p = job.payload as Record<string, string>;
  switch (job.type as JobType) {
    case "discovery.run": await executeJob(p.jobId); return;
    case "guest.deepen": if (job.workspaceId) await deepenPaid(job.workspaceId, p.companyId); return;
    case "whatsapp.list": if (job.workspaceId) await runWhatsAppListChunk(job.workspaceId, p as never); return;
    case "send.tick": await sendTick(); return;
    case "replies.sync": {
      const accts = await db.select().from(schema.emailAccounts).where(and(eq(schema.emailAccounts.status, "active"), inArray(schema.emailAccounts.provider, ["gmail", "microsoft", "smtp"])));
      for (const a of accts) await syncAccount(a);
      return;
    }
    case "autopilot.run": await runAutopilot(p.companyId); return;
    case "digest.global": {
      const wss = await db.select({ id: schema.workspaces.id }).from(schema.workspaces);
      for (const w of wss) await saveAndSendDigest(w.id, "global", null, null);
      return;
    }
    case "briefs.queue_sweep": {
      const briefs = await db.select({ b: schema.leadBriefs, c: schema.companies }).from(schema.leadBriefs).innerJoin(schema.companies, eq(schema.companies.id, schema.leadBriefs.companyId))
        .where(and(eq(schema.leadBriefs.executionMode, "QUEUE"), eq(schema.leadBriefs.status, "queued"), eq(schema.leadBriefs.archived, false), eq(schema.companies.systemEnabled, true)));
      const seen = new Set<string>();
      for (const { b } of briefs) {
        if (seen.has(b.companyId)) continue; // one brief per company per sweep
        seen.add(b.companyId);
        try {
          const job = await createDiscoveryJob({ workspaceId: b.workspaceId, companyId: b.companyId, briefId: b.id, kind: "brief", provider: "osm", actor: { type: "system" } });
          if (job.status === "pending") await enqueue("discovery.run", { jobId: job.id }, { workspaceId: b.workspaceId, key: `disc:${job.id}` });
        } catch (e) {
          await db.update(schema.leadBriefs).set({ status: "failed" }).where(eq(schema.leadBriefs.id, b.id));
          console.error("[sweep]", (e as Error).message);
        }
      }
      return;
    }
    default: throw new Error(`Unknown job type ${job.type}`);
  }
}

/** Cron-like scheduler: called once a minute by the worker. Idempotency keys make it safe to run on several workers. */
export async function scheduleTick(now = new Date()) {
  const minute = Math.floor(now.getTime() / 60_000);
  await enqueue("send.tick", {}, { key: `send:${minute}`, maxAttempts: 1 });
  void resumeStaleRuns().catch(() => {}); // pipeline runs cut short by a restart
  if (minute % 5 === 0) await enqueue("replies.sync", {}, { key: `sync:${minute}`, maxAttempts: 1 });
  if (minute % 10 === 0) await enqueue("briefs.queue_sweep", {}, { key: `sweep:${minute}`, maxAttempts: 1 });

  const settings = await db.select({ s: schema.autopilotSettings, c: schema.companies }).from(schema.autopilotSettings).innerJoin(schema.companies, eq(schema.companies.id, schema.autopilotSettings.companyId)).where(and(eq(schema.autopilotSettings.enabled, true), eq(schema.companies.systemEnabled, true)));
  for (const { s } of settings) {
    const { date, hour } = localParts(now, s.timezone);
    const lastDate = s.lastRunAt ? localParts(s.lastRunAt, s.timezone).date : null;
    if (hour >= s.runHour && lastDate !== date) await enqueue("autopilot.run", { companyId: s.companyId }, { workspaceId: s.workspaceId, key: `autopilot:${s.companyId}:${date}`, maxAttempts: 2 });
  }
  const utcHour = now.getUTCHours();
  if (utcHour === 15) await enqueue("digest.global", {}, { key: `digest-global:${now.toISOString().slice(0, 10)}`, maxAttempts: 2 });
}
