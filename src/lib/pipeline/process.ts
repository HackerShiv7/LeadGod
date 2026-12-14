import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activity } from "@/lib/core/log";
import { snapshotSite, detectSignals } from "@/lib/signals/engine";
import { enrichContacts, companyFit, splitName, seniorityOf } from "@/lib/enrichment/engine";
import { applyPattern, inferPattern, verifyEmail, PATTERNS, type Pattern } from "@/lib/verification/engine";
import { findEmail, findLinkedIn, findPeopleAtDomain, emailsInText, type FoundEmail } from "@/lib/enrichment/email-finders";
import { recordUsage } from "@/lib/core/log";
import { clamp } from "@/lib/utils";
import * as cheerio from "cheerio";

const BOOKING_WORDS = /book|appointment|schedul|reserv/i;

/** Re-verify a contact's email and persist the result. */
export async function verifyContact(contactId: string) {
  const [c] = await db.select().from(schema.contacts).where(eq(schema.contacts.id, contactId));
  if (!c?.email) return null;
  const [lead] = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.id, c.discoveredCompanyId));
  const published = await db.select().from(schema.enrichmentRecords).where(and(eq(schema.enrichmentRecords.contactId, c.id), eq(schema.enrichmentRecords.field, "email_published")));
  let res;
  if (c.isDemo) {
    // Demo leads sit on reserved .example domains; they can never be delivered for real.
    res = { email: c.email, status: "VERIFIED" as const, deliverable: true, mxHost: null, mxProvider: null, pattern: null, method: "demo-simulated", provider: "demo", catchAll: null, details: { reason: "Demo contact. Only the dry-run mailbox can 'send' to it; nothing is delivered." } };
  } else {
    const foundBy = (await db.select().from(schema.enrichmentRecords).where(and(eq(schema.enrichmentRecords.contactId, c.id), inArray(schema.enrichmentRecords.field, ["email_found_valid", "email_found_risky"]))))[0];
    res = await verifyEmail(c.email, {
      publishedOnSite: published.length > 0, guessed: published.length === 0 && !foundBy, pattern: published.length || foundBy ? null : c.contactSource.includes("pattern") ? "pattern" : null,
      finder: foundBy && foundBy.value.toLowerCase() === c.email.toLowerCase() ? { provider: foundBy.provider, status: foundBy.field === "email_found_valid" ? "valid" : "risky" } : undefined,
    });
  }
  await db.insert(schema.emailVerifications).values({ workspaceId: c.workspaceId, contactId: c.id, ...res });
  await db.update(schema.contacts).set({ emailStatus: res.status }).where(eq(schema.contacts.id, c.id));
  if (res.status === "INVALID" && lead) {
    await db.insert(schema.suppressionList).values({ workspaceId: c.workspaceId, value: c.email.toLowerCase(), kind: "email", reason: "invalid", source: "verification" }).onConflictDoNothing();
  }
  return res;
}

/**
 * Full analysis of one discovered company: read the site → buying signals →
 * decision-makers + fit → emails (published or pattern guess) → verification.
 * Honest by construction: every stored value carries its source.
 */
export async function processLead(leadId: string) {
  const [lead] = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.id, leadId));
  if (!lead) throw new Error("Lead not found");
  const ws = lead.workspaceId;
  const [seller] = await db.select().from(schema.companies).where(eq(schema.companies.id, lead.companyId));
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, lead.companyId));
  const [brief] = lead.briefId ? await db.select().from(schema.leadBriefs).where(eq(schema.leadBriefs.id, lead.briefId)) : [];
  const minFit = brief?.minFitScore ?? 6;

  if (lead.isDemo) return processDemoLead(lead, minFit);
  if (!lead.website) {
    await db.update(schema.discoveredCompanies).set({ status: "disqualified", fitReasoning: "No website to analyse.", fitScore: 1, analyzedAt: new Date() }).where(eq(schema.discoveredCompanies.id, leadId));
    return;
  }

  const snap = await snapshotSite(lead.website);
  if (!snap.home) {
    await db.update(schema.discoveredCompanies).set({ status: "error", lastError: snap.errors[0] ?? "Website unreachable", analyzedAt: new Date() }).where(eq(schema.discoveredCompanies.id, leadId));
    return;
  }
  const wantsBooking = BOOKING_WORDS.test(`${brief?.description ?? ""} ${brief?.leadRequirements ?? ""} ${profile?.productsServices ?? ""} ${profile?.painPoints ?? ""}`);
  const signals = detectSignals(snap, { wantsBooking });
  for (const s of signals) await db.insert(schema.buyingSignals).values({ workspaceId: ws, discoveredCompanyId: leadId, ...s }).onConflictDoNothing();

  const found = await enrichContacts({
    snap, companyName: lead.name, signals: signals.map((s) => s.name),
    sellerContext: `${seller.name}: ${profile?.productsServices ?? ""}. ICP: ${profile?.idealCustomerProfile ?? ""}`,
  });

  // Published staff emails reveal this company's address pattern.
  const domain = lead.domain ?? "";
  const siteEmails = new Set<string>();
  for (const p of [snap.home, ...snap.pages]) for (const m of p.html.matchAll(/mailto:([a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) siteEmails.add(m[1].toLowerCase());
  // Addresses written as plain or obfuscated text ("name [at] site.com"), not just mailto: links.
  for (const p of [snap.home, ...snap.pages]) for (const e of emailsInText(cheerio.load(p.html)("body").text(), domain)) siteEmails.add(e);
  const emailDomain = [...siteEmails].find((e) => e.endsWith(`@${domain}`))?.split("@")[1] ?? domain;

  // The site names nobody (or one person): Hunter's domain search can name up to two decision-makers, with job titles.
  const finderEmails = new Map<string, FoundEmail>();
  if (found.length < 2 && emailDomain) {
    const names = new Set(found.map((f) => f.fullName.toLowerCase()));
    const people = await findPeopleAtDomain(emailDomain, 2 - found.length);
    if (people.length) await recordUsage(ws, "hunter", "domain_search", 0, 1, leadId);
    for (const p of people) {
      if (names.has(p.fullName.toLowerCase())) continue;
      const seniority = seniorityOf(p.title);
      found.push({ fullName: p.fullName, firstName: p.firstName, lastName: p.lastName, title: p.title, seniority, bio: "", links: [], expertise: [], businessContext: "",
        contactSource: "Hunter.io domain search", sourceUrl: `https://${emailDomain}`, confidence: p.confidence, publishedEmail: null, fitScore: seniority === "owner" ? 8 : seniority === "director" ? 7 : 6,
        fitReasoning: `Named by Hunter.io as “${p.title}” at ${emailDomain}. Not confirmed on the company's own site, so check before sending.`, generatedBy: "heuristic" });
      finderEmails.set(p.fullName.toLowerCase(), { email: p.email, provider: "hunter", confidence: p.confidence, status: p.status, note: "Hunter.io domain search" });
    }
  }

  let pattern: Pattern | null = null;
  for (const c of found) {
    for (const e of siteEmails) { const p = inferPattern(e, c.firstName, c.lastName); if (p) { pattern = p; break; } }
    if (pattern) break;
  }

  for (const c of found) {
    let email = c.publishedEmail;
    let src = "published on company website";
    let finder: FoundEmail | null = null;
    // Order: the company's own site, then Hunter, Anymailfinder and Google, and only then a pattern guess.
    if (!email && emailDomain) {
      finder = finderEmails.get(c.fullName.toLowerCase()) ?? await findEmail({ domain: emailDomain, firstName: c.firstName, lastName: c.lastName, fullName: c.fullName });
      if (finder) { email = finder.email; src = finder.note; await recordUsage(ws, finder.provider, "email_lookup", 0, 1, leadId); }
    }
    const linkedin = await findLinkedIn(c.fullName, lead.name);
    if (linkedin && !c.links.includes(linkedin.url)) c.links = [...c.links, linkedin.url];
    if (!email && emailDomain) {
      const p = pattern ?? "first";
      email = applyPattern(p, c.firstName, c.lastName, emailDomain);
      src = pattern ? `pattern guess (${pattern}, inferred from a published address)` : "pattern guess (first@domain, no pattern evidence)";
    }
    const [row] = await db.insert(schema.contacts).values({
      workspaceId: ws, discoveredCompanyId: leadId, fullName: c.fullName, firstName: c.firstName, lastName: c.lastName, title: c.title, seniority: c.seniority,
      bio: c.bio, links: c.links, expertise: c.expertise, businessContext: c.businessContext,
      contactSource: `${c.contactSource}${email ? `; email: ${src}` : ""}`, sourceUrl: c.sourceUrl, fitScore: c.fitScore, fitReasoning: c.fitReasoning, confidence: c.confidence, email,
    }).onConflictDoNothing().returning();
    if (!row) continue;
    await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: c.generatedBy, field: "identity", value: `${c.fullName}, ${c.title}`, sourceUrl: c.sourceUrl, confidence: c.confidence });
    if (finder) await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: finder.provider, field: finder.status === "valid" ? "email_found_valid" : "email_found_risky", value: finder.email, sourceUrl: finder.sourceUrl ?? null, confidence: finder.confidence });
    if (linkedin) await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "google", field: "linkedin", value: `${linkedin.url} (${linkedin.headline})`, sourceUrl: linkedin.url, confidence: 0.6 });
    if (c.publishedEmail) await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "website", field: "email_published", value: c.publishedEmail, sourceUrl: c.sourceUrl, confidence: 0.9 });
    if (email) await verifyContact(row.id);
  }

  // A shared inbox published on the site is the fallback when no person was found.
  if (!found.length) {
    const generic = [...siteEmails].find((e) => e.endsWith(`@${emailDomain}`));
    if (generic) {
      const [row] = await db.insert(schema.contacts).values({ workspaceId: ws, discoveredCompanyId: leadId, fullName: `${lead.name} (team inbox)`, title: "Shared inbox", seniority: "other", contactSource: "Company website (published email)", sourceUrl: snap.home.finalUrl, email: generic, confidence: 0.5, fitScore: 4, fitReasoning: "No named decision-maker found; using the published shared inbox." }).onConflictDoNothing().returning();
      if (row) {
        await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "website", field: "email_published", value: generic, sourceUrl: snap.home.finalUrl, confidence: 0.9 });
        await verifyContact(row.id);
      }
    }
  }

  const contacts = await db.select().from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, leadId));
  const best = Math.max(0, ...contacts.map((c) => c.fitScore ?? 0));
  const maxConf = Math.max(0, ...signals.map((s) => s.confidence));
  const fit = clamp(contacts.length ? Math.round((best + companyFit(signals.length, true, maxConf)) / 2) : companyFit(signals.length, false, maxConf), 1, 10);
  const status = fit >= minFit && contacts.some((c) => c.email) ? "qualified" : fit >= minFit ? "enriched" : "disqualified";
  await db.update(schema.discoveredCompanies).set({
    status, fitScore: fit, analyzedAt: new Date(), lastError: snap.errors.join("; ") || null,
    fitReasoning: `${signals.length} signal(s) [${signals.map((s) => s.name).join(", ") || "none"}]; ${contacts.length} contact(s); best contact fit ${best || "n/a"}. Minimum fit for this brief: ${minFit}.`,
  }).where(eq(schema.discoveredCompanies.id, leadId));
  await activity(ws, "lead.analyzed", `${lead.name}: fit ${fit}/10, ${status}`, { companyId: lead.companyId, entityType: "discovered_company", entityId: leadId });
}

/** Demo leads get clearly fictional signals/contacts so the pipeline can be rehearsed end-to-end. */
async function processDemoLead(lead: typeof schema.discoveredCompanies.$inferSelect, minFit: number) {
  const ws = lead.workspaceId;
  const h = [...lead.sourceRef].reduce((a, c) => (a * 31 + c.charCodeAt(0)) >>> 0, 3);
  const url = lead.website ?? "https://demo.example";
  const sigs = [
    { type: "missing_online_booking", name: "No online booking found (demo)", evidence: "DEMO DATA: fictional signal for rehearsal. No real website was read.", whyItMatters: "Demo only." },
    { type: "hiring", name: "Hiring activity (demo)", evidence: "DEMO DATA: fictional signal for rehearsal.", whyItMatters: "Demo only." },
    { type: "missing_contact_form", name: "No contact form found (demo)", evidence: "DEMO DATA: fictional signal for rehearsal.", whyItMatters: "Demo only." },
  ].filter((_, i) => (h >> i) % 3 !== 0 || i === 0);
  for (const s of sigs) await db.insert(schema.buyingSignals).values({ workspaceId: ws, discoveredCompanyId: lead.id, sourceUrl: url, confidence: 0.5, ...s }).onConflictDoNothing();
  const first = ["Alex", "Sam", "Jordan", "Casey", "Morgan", "Riley"][h % 6];
  const last = ["Demo", "Example", "Sample", "Placeholder"][(h >> 3) % 4];
  const [row] = await db.insert(schema.contacts).values({
    workspaceId: ws, discoveredCompanyId: lead.id, fullName: `${first} ${last}`, firstName: first, lastName: last, title: "Owner (demo)", seniority: "owner",
    bio: "Fictional demo contact. No real person.", contactSource: "Demo provider", confidence: 0.3, email: `${first}.${last}@${lead.domain}`.toLowerCase(),
    fitScore: 6 + (h % 4), fitReasoning: "Demo score derived from a hash of the source reference. Not a real assessment.", isDemo: true,
  }).onConflictDoNothing().returning();
  if (row) await verifyContact(row.id);
  const fit = 6 + (h % 4);
  await db.update(schema.discoveredCompanies).set({ status: fit >= minFit ? "qualified" : "disqualified", fitScore: fit, analyzedAt: new Date(), fitReasoning: "Demo lead: scores are simulated." }).where(eq(schema.discoveredCompanies.id, lead.id));
  void splitName; void PATTERNS;
}
