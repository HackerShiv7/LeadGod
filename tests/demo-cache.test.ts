import { describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { startRun } from "@/lib/research/agents";
import { reuseDemoScan } from "@/lib/research/demo-cache";
import { audit } from "@/lib/core/log";

const auto = { location: "", bookingUrl: "", auto: true };
async function visitor(site: string) {
  const g = await createGuestWorkspace(site, "");
  return { ws: g.workspace.id, companyId: g.company.id, run: await startRun(g.workspace.id, g.company.id, auto) };
}
async function scanned(site: string) {
  const v = await visitor(site);
  for (let n = 0; n < 10; n++) await db.insert(schema.discoveredCompanies).values({ workspaceId: v.ws, companyId: v.companyId, name: `Co ${n}`, source: "osm", sourceRef: `r${n}` });
  await db.update(schema.agentRuns).set({ status: "done", steps: [{ key: "prospects", status: "done", detail: "Found 10." } as never] }).where(eq(schema.agentRuns.id, v.run.id));
  return v;
}
const count = async (ws: string) => (await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.workspaceId, ws))).length;

describe("demo cache", () => {
  it("serves the same website again in the new visitor's own workspace", async () => {
    await scanned("example.com");
    const next = await visitor("example.com");
    expect(await reuseDemoScan(next.run)).toBe(true);
    expect(await count(next.ws)).toBe(10);
    const other = await visitor("example.net");
    expect(await reuseDemoScan(other.run)).toBe(false);
  });
  it("never shares a scan a visitor has changed", async () => {
    const source = await scanned("example.org");
    await audit(source.ws, { type: "user", id: "x" }, "profile.updated");
    const next = await visitor("example.org");
    expect(await reuseDemoScan(next.run)).toBe(false);
    expect(await count(next.ws)).toBe(0);
  });
});
