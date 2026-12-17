"use server";
import { after } from "next/server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { COUNTRIES } from "@/lib/app/country";
import { run, str } from "@/lib/app/action-utils";
import { assertPublicUrl } from "@/lib/core/safe-fetch";
import { runAgentPipeline, startRun } from "@/lib/research/agents";

export async function runPipeline(fd: FormData) {
  return run("/app/pipeline", async ({ ws, session, company }) => {
    if (!company) throw new Error("Create a company first.");
    // Choosing a country to search is for accounts; a demo visitor's choice is ignored. A chosen country wins over typed text.
    const country = !session.user.isGuest && COUNTRIES.includes(str(fd, "country")) ? str(fd, "country") : "";
    const location = country || str(fd, "location").slice(0, 120);
    const name = str(fd, "companyName").trim().slice(0, 60);
    if (name) await db.update(schema.companies).set({ name }).where(and(eq(schema.companies.id, company.id), eq(schema.companies.workspaceId, ws)));
    let bookingUrl = str(fd, "bookingUrl").slice(0, 300);
    if (bookingUrl) {
      if (!/^https?:\/\//i.test(bookingUrl)) bookingUrl = `https://${bookingUrl}`;
      try { await assertPublicUrl(bookingUrl); } catch { throw new Error("That booking link doesn't look like a public web address."); }
    }
    const [active] = await db.select().from(schema.agentRuns).where(and(eq(schema.agentRuns.companyId, company.id), eq(schema.agentRuns.status, "running")));
    if (active && Date.now() - active.createdAt.getTime() < 10 * 60_000) throw new Error("The agents are already running for this company.");
    const r = await startRun(ws, company.id, { location, bookingUrl, industry: str(fd, "industry").slice(0, 80) });
    after(() => runAgentPipeline(r.id).catch(() => {}));
    return { msg: "The agents are on it. This page updates as each step finishes." };
  });
}

/** Drops one keyword from the profile. Works while the agents run: the search reads the profile's keywords again before it uses them. */
export async function removeKeyword(fd: FormData) {
  return run("/app/pipeline", async ({ ws, company }) => {
    if (!company) throw new Error("Create a company first.");
    const kw = str(fd, "keyword").trim();
    const [p] = await db.select().from(schema.companyProfiles).where(and(eq(schema.companyProfiles.companyId, company.id), eq(schema.companyProfiles.workspaceId, ws)));
    if (!p) throw new Error("No profile yet.");
    await db.update(schema.companyProfiles).set({ keywords: p.keywords.filter((k) => k !== kw) }).where(eq(schema.companyProfiles.id, p.id));
    return { msg: `Removed “${kw}”.` };
  });
}
