import { randomUUID } from "node:crypto";
import { claimNext, completeJob, failJob } from "../src/lib/jobs/queue";
import { handleJob, scheduleTick } from "../src/lib/jobs/handlers";

const id = `worker-${randomUUID().slice(0, 8)}`;
let stopping = false;
process.on("SIGINT", () => (stopping = true));
process.on("SIGTERM", () => (stopping = true));

async function main() {
  console.log(`[${id}] started. Polling every 5s; scheduler every 60s.`);
  let lastTick = 0;
  while (!stopping) {
    const now = Date.now();
    if (now - lastTick >= 60_000) {
      lastTick = now;
      try { await scheduleTick(new Date(now)); } catch (e) { console.error("[scheduler]", e); }
    }
    let job = await claimNext(id);
    while (job) {
      try {
        await handleJob(job);
        await completeJob(job.id);
        console.log(`[${id}] done ${job.type}`);
      } catch (e) {
        console.error(`[${id}] failed ${job.type}:`, (e as Error).message);
        await failJob(job, e);
      }
      job = stopping ? null : await claimNext(id);
    }
    await new Promise((r) => setTimeout(r, 5000));
  }
  console.log(`[${id}] stopped`);
  process.exit(0);
}
main().catch((e) => { console.error(e); process.exit(1); });
