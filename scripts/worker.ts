import { randomUUID } from "node:crypto";
import { claimNext, completeJob, failJob } from "../src/lib/jobs/queue";
import { handleJob, scheduleTick } from "../src/lib/jobs/handlers";

const id = `worker-${randomUUID().slice(0, 8)}`;
let stopping = false;
// If the database cannot be reached many polls in a row, exit so Docker restarts the worker with a clean connection.
let dbFailures = 0;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));
// One stray rejected promise must never take the worker down; log it and keep going.
process.on("unhandledRejection", (e) => console.error("[worker] unhandled rejection", e));
process.on("uncaughtException", (e) => console.error("[worker] uncaught exception", e));

async function main() {
  console.log(`[${id}] started. Polling every 5s; scheduler every 60s.`);
  let lastTick = 0;
  while (!stopping) {
    const now = Date.now();
    if (now - lastTick >= 60_000) {
      lastTick = now;
      try { await scheduleTick(new Date(now)); } catch (e) { console.error("[scheduler]", e); }
    }
    let job = await claimNext(id).then((j) => { dbFailures = 0; return j; }).catch((e) => {
      console.error(`[${id}] claim failed:`, (e as Error).message);
      if (++dbFailures >= 6) { console.error(`[${id}] database unreachable ${dbFailures} times in a row, restarting`); process.exit(1); }
      return null;
    });
    while (job) {
      try {
        await handleJob(job);
        await completeJob(job.id);
        console.log(`[${id}] done ${job.type}`);
      } catch (e) {
        console.error(`[${id}] failed ${job.type}:`, (e as Error).message);
        await failJob(job, e);
      }
      job = stopping ? null : await claimNext(id).catch(() => null);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`[${id}] stopped`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
