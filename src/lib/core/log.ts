import { db, schema } from "@/lib/db";

type Actor = { type: "user" | "system" | "autopilot"; id?: string | null };

export async function audit(
  workspaceId: string,
  actor: Actor,
  action: string,
  entity?: { type: string; id: string } | null,
  meta: Record<string, unknown> = {},
) {
  await db.insert(schema.auditLogs).values({
    workspaceId,
    actorType: actor.type,
    actorId: actor.id ?? null,
    action,
    entityType: entity?.type ?? null,
    entityId: entity?.id ?? null,
    meta,
  });
}

/** Activity events power the Overview feed, digests and analytics. */
export async function activity(
  workspaceId: string,
  type: string,
  message: string,
  opts: { companyId?: string | null; entityType?: string; entityId?: string; meta?: Record<string, unknown> } = {},
) {
  await db.insert(schema.activityLogs).values({
    workspaceId,
    companyId: opts.companyId ?? null,
    type,
    message,
    entityType: opts.entityType ?? null,
    entityId: opts.entityId ?? null,
    meta: opts.meta ?? {},
  });
}

export async function recordUsage(
  workspaceId: string,
  provider: string,
  operation: string,
  costCents = 0,
  units = 1,
  jobId?: string,
) {
  await db.insert(schema.providerUsage).values({ workspaceId, provider, operation, costCents, units, jobId });
}
