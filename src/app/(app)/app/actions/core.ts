"use server";
import { parseSearch, SIGNAL_LABELS } from "@/lib/discovery/plain";
import { and, eq } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { after } from "next/server";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { run, str, num, list } from "@/lib/app/action-utils";
import { setActiveCompany } from "@/lib/app/context";
import { requireAccount } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";
import { domainOf, normalizeUrl } from "@/lib/utils";
import { approveJob, createDiscoveryJob, executeJob, type Provider } from "@/lib/discovery/run";
import { processLead, verifyContact } from "@/lib/pipeline/process";

const own = <T extends { workspaceId: unknown }>(t: T) => t;
void own;

// ───────── Companies & profiles ─────────
export async function createCompany(fd: FormData) {
  return run("/app/companies", async ({ ws, session }) => {
    const name = str(fd, "name");
    const website = normalizeUrl(str(fd, "website"));
    if (!name) throw new Error("Enter a company name.");
    if (!domainOf(website)) throw new Error("Enter a valid website, like example.com.");
    const [c] = await db.insert(schema.companies).values({ workspaceId: ws, name, website }).returning();
    await db.insert(schema.companyProfiles).values({ workspaceId: ws, companyId: c.id });
    await db.insert(schema.autopilotSettings).values({ workspaceId: ws, companyId: c.id });
    await audit(ws, { type: "user", id: session.user.id }, "company.created", { type: "company", id: c.id });
    await setActiveCompany(c.id);
    return { msg: `${name} created. Fill in its profile so the AI knows what you sell.`, to: "/app/profile" };
  });
}

export async function updateCompany(fd: FormData) {
  return run("/app/companies", async ({ ws }) => {
    const id = str(fd, "id");
    const name = str(fd, "name");
    const website = normalizeUrl(str(fd, "website"));
    if (!name || !domainOf(website)) throw new Error("Name and a valid website are required.");
    await db.update(schema.companies).set({ name, website }).where(and(eq(schema.companies.id, id), eq(schema.companies.workspaceId, ws)));
    return { msg: "Company updated." };
  });
}

export async function toggleSystem(fd: FormData) {
  return run("/app/companies", async ({ ws, session }) => {
    const id = str(fd, "id");
    const on = str(fd, "on") === "1";
    await db.update(schema.companies).set({ systemEnabled: on }).where(and(eq(schema.companies.id, id), eq(schema.companies.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, on ? "company.enabled" : "company.disabled", { type: "company", id });
    return { msg: on ? "Company enabled." : "Company master switch is off: discovery, sending and Autopilot are paused." };
  });
}

export async function deleteCompany(fd: FormData) {
  return run("/app/companies", async ({ ws, session }) => {
    const id = str(fd, "id");
    if (str(fd, "confirm") !== "DELETE") throw new Error('Type DELETE to confirm. This permanently removes the company, its leads, campaigns and messages.');
    await db.delete(schema.companies).where(and(eq(schema.companies.id, id), eq(schema.companies.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, "company.deleted", { type: "company", id });
    return { msg: "Company and all its data were deleted." };
  });
}

const profileSchema = z.object({ senderName: z.string().max(80), postalAddress: z.string().max(300), bookingUrl: z.string().max(300).refine((v) => !v || /^https?:\/\//i.test(v), "Booking link must start with http:// or https://") });
export async function saveProfile(fd: FormData) {
  return run("/app/profile", async ({ ws, session }) => {
    const companyId = str(fd, "companyId");
    const p = profileSchema.parse({ senderName: str(fd, "senderName"), postalAddress: str(fd, "postalAddress"), bookingUrl: str(fd, "bookingUrl") });
    await db.update(schema.companyProfiles).set({
      description: str(fd, "description"), productsServices: str(fd, "productsServices"), targetIndustries: list(fd, "targetIndustries"),
      idealCustomerProfile: str(fd, "idealCustomerProfile"), targetCountries: list(fd, "targetCountries"), targetRegions: list(fd, "targetRegions"),
      companySize: str(fd, "companySize"), painPoints: str(fd, "painPoints"), uniqueSellingPropositions: str(fd, "usps"), competitors: str(fd, "competitors"),
      excludedIndustries: list(fd, "excludedIndustries"), preferredSources: fd.getAll("preferredSources").map(String), ...p,
    }).where(and(eq(schema.companyProfiles.companyId, companyId), eq(schema.companyProfiles.workspaceId, ws)));
    await audit(ws, { type: "user", id: session.user.id }, "profile.updated", { type: "company", id: companyId });
    return { msg: "Profile saved. The AI will use it for queries, qualification and emails." };
  });
}

// ───────── Lead briefs ─────────
export async function createBrief(fd: FormData) {
  return run("/app/briefs", async ({ ws, session }) => {
    const companyId = str(fd, "companyId");
    const description = str(fd, "description");
    const name = str(fd, "name") || description.slice(0, 50);
    if (description.length < 15) throw new Error("Describe who you want to find in a sentence or two.");
    const [own] = await db.select({ id: schema.companies.id }).from(schema.companies).where(and(eq(schema.companies.id, companyId), eq(schema.companies.workspaceId, ws)));
    if (!own) throw new Error("Company not found.");
    const mode = str(fd, "executionMode") === "RUN_NOW" ? "RUN_NOW" : "QUEUE";
    const [b] = await db.insert(schema.leadBriefs).values({
      workspaceId: ws, companyId, name, description, targetLocation: str(fd, "targetLocation"), targetIndustry: str(fd, "targetIndustry"), companySize: str(fd, "companySize"),
      leadRequirements: str(fd, "leadRequirements"), minFitScore: Math.min(10, Math.max(1, num(fd, "minFitScore", 6))), dailyLeadTarget: Math.min(100, Math.max(1, num(fd, "dailyLeadTarget", 10))),
      executionMode: mode, status: "queued",
    }).returning();
    await audit(ws, { type: "user", id: session.user.id }, "brief.created", { type: "lead_brief", id: b.id }, { mode });
    if (mode === "RUN_NOW") {
      const job = await createDiscoveryJob({ workspaceId: ws, companyId, briefId: b.id, kind: "brief", provider: "osm", actor: { type: "user", id: session.user.id } });
      after(() => executeJob(job.id).catch(() => {}));
      return { msg: "Brief created and discovery started. Results appear in Lead Discovery in a minute.", to: "/app/discovery" };
    }
    return { msg: "Brief queued. It runs at the next scheduled sweep (the worker checks every 10 minutes)." };
  });
}

export async function runBriefNow(fd: FormData) {
  return run("/app/briefs", async ({ ws, session }) => {
    const id = str(fd, "id");
    const [b] = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.id, id), eq(schema.leadBriefs.workspaceId, ws)));
    if (!b) throw new Error("Brief not found.");
    const provider = (["osm", "wikidata", "exa", "demo", "overture", "serper"].includes(str(fd, "provider")) ? str(fd, "provider") : "osm") as Provider;
    const job = await createDiscoveryJob({ workspaceId: ws, companyId: b.companyId, briefId: id, kind: "brief", provider, actor: { type: "user", id: session.user.id } });
    if (job.status === "awaiting_approval") return { msg: `This search costs about $${(job.estimatedCostCents / 100).toFixed(2)}. Approve it in Lead Discovery to run it.`, to: "/app/discovery" };
    after(() => executeJob(job.id).catch(() => {}));
    return { msg: "Discovery started.", to: "/app/discovery" };
  });
}

export async function archiveBrief(fd: FormData) {
  return run("/app/briefs", async ({ ws }) => {
    await db.update(schema.leadBriefs).set({ archived: str(fd, "archive") === "1" }).where(and(eq(schema.leadBriefs.id, str(fd, "id")), eq(schema.leadBriefs.workspaceId, ws)));
    return { msg: "Brief updated." };
  });
}

// ───────── Discovery ─────────
export async function startDiscovery(fd: FormData) {
  return run("/app/discovery", async ({ ws, session, company }) => {
    if (!company) throw new Error("Create a company first.");
    const provider = (["osm", "wikidata", "exa", "demo", "overture", "serper"].includes(str(fd, "provider")) ? str(fd, "provider") : "osm") as Provider;
    const briefId = str(fd, "briefId") || null;
    const job = await createDiscoveryJob({ workspaceId: ws, companyId: company.id, briefId, kind: briefId ? "brief" : "exploration", provider, actor: { type: "user", id: session.user.id } });
    if (job.status === "awaiting_approval") return { msg: `Estimated cost $${(job.estimatedCostCents / 100).toFixed(2)}. Review and approve below.` };
    after(() => executeJob(job.id).catch(() => {}));
    return { msg: briefId ? "Discovery started for the brief." : "Exploration started. New queries were generated from your company profile." };
  });
}

export async function approveDiscovery(fd: FormData) {
  return run("/app/discovery", async ({ ws, session }) => {
    requireAccount(session); // paid searches cost money, so they need a real account
    const job = await approveJob(ws, str(fd, "jobId"), session.user.id);
    if (!job) throw new Error("This job is no longer waiting for approval.");
    after(() => executeJob(job.id).catch(() => {}));
    return { msg: "Approved. Running the paid search now." };
  });
}

export async function cancelDiscovery(fd: FormData) {
  return run("/app/discovery", async ({ ws }) => {
    await db.update(schema.discoveryJobs).set({ status: "cancelled", finishedAt: new Date() }).where(and(eq(schema.discoveryJobs.id, str(fd, "jobId")), eq(schema.discoveryJobs.workspaceId, ws), eq(schema.discoveryJobs.status, "awaiting_approval")));
    return { msg: "Search cancelled. Nothing was spent." };
  });
}

// ───────── Leads ─────────
export async function analyzeLead(fd: FormData) {
  const id = str(fd, "id");
  return run(`/app/leads/${id}`, async ({ ws }) => {
    const [l] = await db.select({ id: schema.discoveredCompanies.id }).from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.id, id), eq(schema.discoveredCompanies.workspaceId, ws)));
    if (!l) throw new Error("Lead not found.");
    await db.delete(schema.buyingSignals).where(eq(schema.buyingSignals.discoveredCompanyId, id));
    await processLead(id);
    revalidatePath("/app/leads");
    return { msg: "Lead re-analysed from its current website." };
  });
}

export async function reverifyContact(fd: FormData) {
  const back = str(fd, "back") || "/app/verification";
  return run(back, async ({ ws }) => {
    const [c] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.id, str(fd, "id")), eq(schema.contacts.workspaceId, ws)));
    if (!c) throw new Error("Contact not found.");
    const r = await verifyContact(c.id);
    return { msg: r ? `Result: ${r.status}. ${String(r.details.reason ?? "")}` : "Contact has no email to verify." };
  });
}

export async function setContactEmail(fd: FormData) {
  const back = str(fd, "back") || "/app/people";
  return run(back, async ({ ws }) => {
    const email = str(fd, "email").toLowerCase();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) throw new Error("Enter a valid email address.");
    const id = str(fd, "id");
    const [mine] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(and(eq(schema.contacts.id, id), eq(schema.contacts.workspaceId, ws)));
    if (!mine) throw new Error("Contact not found.");
    await db.update(schema.contacts).set({ email, emailStatus: "UNKNOWN", contactSource: "Entered manually" }).where(and(eq(schema.contacts.id, id), eq(schema.contacts.workspaceId, ws)));
    const r = await verifyContact(id);
    return { msg: `Saved. Verification: ${r?.status ?? "n/a"}. Manually entered addresses stay GUESS until a provider confirms them.` };
  });
}

// ───────── Plain-English search ─────────
export async function quickSearch(fd: FormData) {
  return run("/app/discovery", async ({ ws, session, company }) => {
    if (!company) throw new Error("Create a company first.");
    const text = str(fd, "query");
    if (text.length < 6) throw new Error("Describe who you want, e.g. “dental clinics in Austin, Texas without online booking”.");
    const p = parseSearch(text);
    if (!p.industry) throw new Error("Say what kind of business you want to find, e.g. “dental clinics”.");
    if (!p.location) throw new Error("Add a place, e.g. “in Austin, Texas”.");
    const [b] = await db.insert(schema.leadBriefs).values({
      workspaceId: ws, companyId: company.id, name: p.summary.slice(0, 60), description: text.length >= 15 ? text : `${text} (quick search)`,
      targetLocation: p.location, targetIndustry: p.industry, leadRequirements: p.signals.map((s) => SIGNAL_LABELS[s]).join(", "), executionMode: "RUN_NOW", status: "queued",
    }).returning();
    const job = await createDiscoveryJob({ workspaceId: ws, companyId: company.id, briefId: b.id, kind: "brief", provider: "osm", actor: { type: "user", id: session.user.id } });
    after(() => executeJob(job.id).catch(() => {}));
    const to = p.signals.length ? `/app/leads?signal=${p.signals.join(",")}` : "/app/discovery";
    return { msg: `Searching: ${p.summary}. ${p.signals.length ? "The Leads page is filtered to your signals and fills in as sites are checked." : "Results appear below."}`, to };
  });
}
