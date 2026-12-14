import { beforeAll, describe, expect, it } from "vitest";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { industriesIn, readSite, resumeStaleRuns, runAgentPipeline, startRun } from "@/lib/research/agents";
import { extractKeywords, placeFromText } from "@/lib/research/site";
import { planStrategy } from "@/lib/research/strategy";

const S = schema;
let ws = "", companyId = "";

beforeAll(async () => {
  const [u] = await db.insert(S.users).values({ email: "agents@t.test", name: "A", passwordHash: "x" }).returning();
  const [w] = await db.insert(S.workspaces).values({ name: "Agents" }).returning();
  await db.insert(S.memberships).values({ userId: u.id, workspaceId: w.id, role: "owner" });
  ws = w.id;
  const [c] = await db.insert(S.companies).values({ workspaceId: ws, name: "agents-test.example", website: "https://agents-test.example" }).returning();
  companyId = c.id;
  await db.insert(S.companyProfiles).values({ workspaceId: ws, companyId, senderName: "Jo Park", postalAddress: "1 Main St, Austin TX" });
});

describe("site understanding", () => {
  it("extracts weighted keywords and drops boilerplate", () => {
    const k = extractKeywords({ title: "HackOverSecurity | Ethical hacking training", description: "Live courses in ethical hacking, pentesting and digital forensics.", headings: ["Ethical hacking course", "Pentesting lab", "Contact us"], text: "ethical hacking pentesting forensics privacy policy cookies ethical hacking lab pentesting lab" });
    expect(k).toContain("ethical hacking");
    expect(k.join(" ")).not.toMatch(/privacy|cookies|contact/);
  });
  it("finds a city from US and international addresses, and nothing from plain prose", () => {
    expect(placeFromText("Visit us at 12 Main St, Austin, TX 78701 today")).toBe("Austin, TX");
    expect(placeFromText("Peelamedu, Coimbatore, Tamil Nadu 641004")).toMatch(/Tamil Nadu|Coimbatore/);
    expect(placeFromText("We love great service and happy customers")).toBe("");
  });
  it("only counts industries the site text really mentions", () => {
    expect(industriesIn("Our dental team: dentist, dental hygiene and dental implants")).toEqual(["dental clinic"]);
    expect(industriesIn("We make software")).toEqual([]);
  });
  it("refuses private addresses instead of reading them (SSRF guard)", async () => {
    expect((await readSite("http://127.0.0.1/")).ok).toBe(false);
  });
  it("plans segments from themes without an AI key, and honours a requested target", async () => {
    const site = { website: "https://x.example", domain: "x.example", ok: true, name: "X", title: "X", description: "Ethical hacking and pentesting training", headings: ["Cybersecurity courses"], text: "", pages: [], keywords: ["ethical hacking", "pentesting"], emails: [], phones: [], socials: [], location: null };
    const res = { description: "", productsServices: "", painPoints: "", usps: "", competitors: "", industriesMentioned: [], keywords: [], by: "heuristic" as const };
    const s = await planStrategy(site, res, "Austin, TX");
    expect(s.by).toBe("heuristic");
    expect(s.segments.map((x) => x.industry)).toContain("engineering college");
    expect(s.segments.map((x) => x.industry)).not.toContain("software company");
    const t = await planStrategy(site, res, "Austin, TX", "dental clinic");
    expect(t.segments).toHaveLength(1);
    expect(t.segments[0].industry).toBe("dental clinic");
  });
});

describe("automatic pipeline", () => {
  it("stops honestly when the site is unreadable and no target is known, inventing nothing", async () => {
    const run = await startRun(ws, companyId, { location: "", bookingUrl: "", auto: true });
    await runAgentPipeline(run.id);
    const [done] = await db.select().from(S.agentRuns).where(eq(S.agentRuns.id, run.id));
    expect(done.status).toBe("done");
    expect(done.steps.map((s) => s.key)).toEqual(["read_site", "competitors", "campaign", "prospects", "people", "emails"]);
    expect(done.steps[0].detail).toMatch(/could not|HTTP/i);
    expect(done.steps.slice(3).every((s) => s.status === "skipped")).toBe(true);
    expect(await db.select().from(S.leadBriefs).where(eq(S.leadBriefs.companyId, companyId))).toHaveLength(0);
  });

  it("with a target and place: runs every step, drafts only, uses the booking link, sends nothing", async () => {
    const run = await startRun(ws, companyId, { location: "Austin, Texas", bookingUrl: "https://cal.com/acme/demo", industry: "dental clinic" });
    await runAgentPipeline(run.id);
    const [done] = await db.select().from(S.agentRuns).where(eq(S.agentRuns.id, run.id));
    expect(done.steps.filter((s) => s.status === "failed").map((s) => `${s.key}: ${s.detail}`)).toEqual([]);
    expect(done.status).toBe("done");
    const [p] = await db.select().from(S.companyProfiles).where(eq(S.companyProfiles.companyId, companyId));
    expect(p.bookingUrl).toBe("https://cal.com/acme/demo");
    expect(p.targetIndustries).toEqual(["dental clinic"]);
    const briefs = await db.select().from(S.leadBriefs).where(eq(S.leadBriefs.companyId, companyId));
    expect(briefs.length).toBe(1);
    const camps = await db.select().from(S.campaigns).where(eq(S.campaigns.companyId, companyId));
    for (const c of camps) { expect(c.status).toBe("draft"); expect(c.cta).toContain("https://cal.com/acme/demo"); }
    expect(await db.select().from(S.emailMessages).where(eq(S.emailMessages.workspaceId, ws))).toHaveLength(0);
  });

  it("a run cut short by a restart is picked up again, and a fresh one is left alone", async () => {
    const stuck = await startRun(ws, companyId, { location: "Austin, Texas", bookingUrl: "", industry: "dental clinic" });
    const fresh = await startRun(ws, companyId, { location: "Austin, Texas", bookingUrl: "", industry: "dental clinic" });
    await db.update(S.agentRuns).set({ updatedAt: new Date(Date.now() - 10 * 60_000) }).where(eq(S.agentRuns.id, stuck.id));
    await resumeStaleRuns();
    const [a] = await db.select().from(S.agentRuns).where(eq(S.agentRuns.id, stuck.id));
    const [b] = await db.select().from(S.agentRuns).where(eq(S.agentRuns.id, fresh.id));
    expect(a.status).toBe("done");
    expect(b.status).toBe("running");
  });
});
