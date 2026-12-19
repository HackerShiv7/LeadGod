import { and, asc, eq, lte, or, isNull, lt, sql } from "drizzle-orm";
import { db, schema } from "@/lib/db";

export type JobType =
  | "discovery.run"
  | "pipeline.process_company"
  | "send.tick"
  | "replies.sync"
  | "autopilot.run"
  | "digest.company"
  | "digest.global"
  | "briefs.queue_sweep"
  | "exploration.run"
  | "guest.deepen"
  | "whatsapp.list";

/**
 * Enqueue a job. With an idempotency key, a second enqueue of the same key is a no-op,
 * so retries and overlapping schedulers can't double-run work.
 */
export async function enqueue(
  type: JobType,
  payload: Record<string, unknown>,
  opts: { workspaceId?: string | null; runAt?: Date; key?: string; maxAttempts?: number } = {},
) {
  const rows = await db
    .insert(schema.scheduledJobs)
    .values({
      type,
      payload,
      workspaceId: opts.workspaceId ?? null,
      runAt: opts.runAt ?? new Date(),
      idempotencyKey: opts.key ?? null,
      maxAttempts: opts.maxAttempts ?? 3,
    })
    .onConflictDoNothing({ target: schema.scheduledJobs.idempotencyKey })
    .returning({ id: schema.scheduledJobs.id });
  return rows[0]?.id ?? null;
}

const STALE_LOCK_MS = 10 * 60 * 1000;

/** Atomically claim the next due job (UPDATE ... RETURNING guards against double-claim). */
export async function claimNext(workerId: string) {
  const now = new Date();
  const candidate = await db
    .select({ id: schema.scheduledJobs.id })
    .from(schema.scheduledJobs)
    .where(
      and(
        lte(schema.scheduledJobs.runAt, now),
        or(
          eq(schema.scheduledJobs.status, "pending"),
          and(eq(schema.scheduledJobs.status, "running"), lt(schema.scheduledJobs.lockedAt, new Date(now.getTime() - STALE_LOCK_MS))),
        ),
      ),
    )
    .orderBy(asc(schema.scheduledJobs.runAt))
    .limit(1);
  if (!candidate[0]) return null;
  const claimed = await db
    .update(schema.scheduledJobs)
    .set({ status: "running", lockedAt: now, lockedBy: workerId, attempts: sql`${schema.scheduledJobs.attempts} + 1` })
    .where(
      and(
        eq(schema.scheduledJobs.id, candidate[0].id),
        or(eq(schema.scheduledJobs.status, "pending"), eq(schema.scheduledJobs.status, "running")),
        or(isNull(schema.scheduledJobs.lockedBy), lt(schema.scheduledJobs.lockedAt, new Date(now.getTime() - STALE_LOCK_MS)), eq(schema.scheduledJobs.status, "pending")),
      ),
    )
    .returning();
  return claimed[0] ?? null;
}

export async function completeJob(id: string) {
  await db
    .update(schema.scheduledJobs)
    .set({ status: "done", finishedAt: new Date(), lockedBy: null })
    .where(eq(schema.scheduledJobs.id, id));
}

export async function failJob(job: typeof schema.scheduledJobs.$inferSelect, error: unknown) {
  const msg = error instanceof Error ? error.message : String(error);
  const retry = job.attempts < job.maxAttempts;
  // Exponential backoff: 1m, 4m, 16m…
  const delay = 60_000 * Math.pow(4, Math.max(0, job.attempts - 1));
  await db
    .update(schema.scheduledJobs)
    .set({
      status: retry ? "pending" : "failed",
      lastError: msg.slice(0, 2000),
      runAt: retry ? new Date(Date.now() + delay) : job.runAt,
      lockedBy: null,
      finishedAt: retry ? null : new Date(),
    })
    .where(eq(schema.scheduledJobs.id, job.id));
}
