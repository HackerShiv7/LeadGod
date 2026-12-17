import { and, eq, inArray } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { activity } from "@/lib/core/log";
import { snapshotSite, detectSignals } from "@/lib/signals/engine";
import { enrichContacts, companyFit, splitName, seniorityOf } from "@/lib/enrichment/engine";
import { applyPattern, inferPattern, verifyEmail, PATTERNS, type Pattern } from "@/lib/verification/engine";
import { findEmail, findLinkedIn, emailsInText, rankOrgEmails, type FoundEmail } from "@/lib/enrichment/email-finders";
import { recordUsage } from "@/lib/core/log";
import { clamp, domainOf } from "@/lib/utils";
import { findWebsite, linkedinPeople, phonesInHtml, socialContacts, wikidataContact } from "@/lib/enrichment/more-contacts";
import { env } from "@/lib/core/env";
import { tierOf } from "@/lib/billing/access";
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
  let [lead] = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.id, leadId));
  if (!lead) throw new Error("Lead not found");
  const ws = lead.workspaceId;
  const [seller] = await db.select().from(schema.companies).where(eq(schema.companies.id, lead.companyId));
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, lead.companyId));
  const [brief] = lead.briefId ? await db.select().from(schema.leadBriefs).where(eq(schema.leadBriefs.id, lead.briefId)) : [];
  const minFit = brief?.minFitScore ?? 6;

  if (lead.isDemo) return processDemoLead(lead, minFit);
  // A listing without a website: look for the company's own site first, then fall back to public databases, LinkedIn results and social posts.
  if (!lead.website) {
    const site = lead.source === "google_places" || (await tierOf(ws)) === "paid" ? await findWebsite(lead.name, lead.city ?? lead.region) : null;
    if (site) {
      const dom = domainOf(site);
      await db.update(schema.discoveredCompanies).set({ website: site, domain: dom }).where(eq(schema.discoveredCompanies.id, leadId));
      lead = { ...lead, website: site, domain: dom };
    }
  }
  if (!lead.website) {
    await extraStages({ lead, ws, leadId, sourceUrl: lead.sourceUrl ?? "", domain: "", pattern: null });
    const cs = await db.select().from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, leadId));
    const any = cs.some((c) => c.email);
    await db.update(schema.discoveredCompanies).set({
      status: any ? "qualified" : "disqualified", fitScore: any ? 6 : 1, analyzedAt: new Date(),
      fitReasoning: any ? "No website was found, but contact details were found in public databases, Google results or social posts." : "No website was found and no public contact details turned up.",
    }).where(eq(schema.discoveredCompanies.id, leadId));
    return;
  }

  const snap = await snapshotSite(lead.website!);
  if (!snap.home) {
    await db.update(schema.discoveredCompanies).set({ status: "error", lastError: snap.errors[0] ?? "Website unreachable", analyzedAt: new Date() }).where(eq(schema.discoveredCompanies.id, leadId));
    return;
  }
  const wantsBooking = BOOKING_WORDS.test(`${brief?.description ?? ""} ${brief?.leadRequirements ?? ""} ${profile?.productsServices ?? ""} ${profile?.painPoints ?? ""}`);
  const signals = detectSignals(snap, { wantsBooking });
  for (const s of signals) await db.insert(schema.buyingSignals).values({ workspaceId: ws, discoveredCompanyId: leadId, ...s }).onConflictDoNothing();

  // Phone numbers the company publishes on its own pages (mobiles first, so they can be used for WhatsApp).
  if (!lead.phone) {
    const nums = [...new Set([snap.home, ...snap.pages].flatMap((p) => phonesInHtml(p.html)))];
    if (nums[0]) { await db.update(schema.discoveredCompanies).set({ phone: `+${nums[0]}` }).where(eq(schema.discoveredCompanies.id, leadId)); lead = { ...lead, phone: `+${nums[0]}` }; }
  }

  const quick = (await tierOf(ws)) === "demo";
  const found = await enrichContacts({
    quick, snap, companyName: lead.name, signals: signals.map((s) => s.name),
    sellerContext: `${seller.name}: ${profile?.productsServices ?? ""}. ICP: ${profile?.idealCustomerProfile ?? ""}`,
  });

  // Published staff emails reveal this company's address pattern.
  const domain = lead.domain ?? "";
  const siteEmails = new Set<string>();
  for (const p of [snap.home, ...snap.pages]) for (const m of p.html.matchAll(/mailto:([a-z0-9._%+'-]+@[a-z0-9.-]+\.[a-z]{2,})/gi)) siteEmails.add(m[1].toLowerCase());
  // Addresses written as plain or obfuscated text ("name [at] site.com"), not just mailto: links.
  for (const p of [snap.home, ...snap.pages]) for (const e of emailsInText(cheerio.load(p.html)("body").text(), domain)) siteEmails.add(e);
  const emailDomain = [...siteEmails].find((e) => e.endsWith(`@${domain}`))?.split("@")[1] ?? domain;

  let pattern: Pattern | null = null;
  for (const c of found) {
    for (const e of siteEmails) { const p = inferPattern(e, c.firstName, c.lastName); if (p) { pattern = p; break; } }
    if (pattern) break;
  }

  for (const c of found) {
    let email = c.publishedEmail;
    let src = "published on company website";
    let finder: FoundEmail | null = null;
    // Order: the company's own site, then Google results, and only then a pattern guess.
    if (!email && emailDomain) {
      finder = await findEmail({ domain: emailDomain, firstName: c.firstName, lastName: c.lastName, fullName: c.fullName });
      if (finder) { email = finder.email; src = finder.note; await recordUsage(ws, finder.provider, "email_lookup", 0, 1, leadId); }
    }
    const linkedin = quick ? null : await findLinkedIn(c.fullName, lead.name);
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

  // Addresses the organisation publishes itself (principal, admissions, placement, office, info...) are used whenever fewer than
  // two named people have a published address. Any department can decide or pass the request to someone who can.
  const peopleWithPublished = found.filter((c) => c.publishedEmail).length;
  if (peopleWithPublished < 2) {
    const taken = new Set((await db.select({ e: schema.contacts.email }).from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, leadId))).map((r) => (r.e ?? "").toLowerCase()));
    const picks = rankOrgEmails([...siteEmails], domain).filter((o) => !taken.has(o.email)).slice(0, 2 - peopleWithPublished);
    for (const o of picks) {
      const [row] = await db.insert(schema.contacts).values({ workspaceId: ws, discoveredCompanyId: leadId, fullName: `${lead.name} (${o.email.split("@")[0]})`, title: o.title, seniority: o.seniority, contactSource: "Company website (published email)", sourceUrl: snap.home.finalUrl, email: o.email, confidence: 0.6, fitScore: o.fitScore, fitReasoning: o.why }).onConflictDoNothing().returning();
      if (row) {
        await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "website", field: "email_published", value: o.email, sourceUrl: snap.home.finalUrl, confidence: 0.9 });
        await verifyContact(row.id);
      }
    }
  }

  // Last resort: a business email listed in a public directory (Overture). It stays RISKY until a provider confirms it.
  const [haveAny] = await db.select({ id: schema.contacts.id }).from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, leadId)).limit(1);
  if (!haveAny) {
    const [dir] = await db.select().from(schema.enrichmentRecords).where(and(eq(schema.enrichmentRecords.discoveredCompanyId, leadId), eq(schema.enrichmentRecords.field, "directory_email"))).limit(1);
    if (dir) {
      const [row] = await db.insert(schema.contacts).values({ workspaceId: ws, discoveredCompanyId: leadId, fullName: `${lead.name} (team inbox)`, title: "Shared inbox", seniority: "other", contactSource: "Public business directory (Overture Maps)", sourceUrl: dir.sourceUrl, email: dir.value, confidence: 0.4, fitScore: 3, fitReasoning: "No named decision-maker found; using the business email listed in a public directory." }).returning();
      if (row) {
        await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "overture", field: "email_found_risky", value: dir.value, sourceUrl: dir.sourceUrl, confidence: 0.4 });
        await verifyContact(row.id);
      }
    }
  }

  await extraStages({ lead, ws, leadId, sourceUrl: snap.home.finalUrl, domain: emailDomain, pattern });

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

type Lead = typeof schema.discoveredCompanies.$inferSelect;

/**
 * Used when the company's own website did not give an email. Tried in this order, stopping as soon as every gap is filled:
 * public databases (Wikidata) → LinkedIn results from Google (titles only) → social posts and ads from Google (snippets only).
 * Nothing found this way is marked VERIFIED: only an address published on the company's own site can be.
 */
async function extraStages(o: { lead: Lead; ws: string; leadId: string; sourceUrl: string; domain: string; pattern: Pattern | null }) {
  if (o.lead.isDemo || env.DEMO_MODE === "on") return;
  const { lead, ws, leadId } = o;
  const tier = await tierOf(ws);
  if (tier === "demo") return; // demo visitors never use lookups that cost quota
  const haveEmail = async () => (await db.select({ e: schema.contacts.email }).from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, leadId))).some((r) => r.e);
  const setPhone = async (p: string | null | undefined) => { if (p && !lead.phone) { lead.phone = p; await db.update(schema.discoveredCompanies).set({ phone: p }).where(eq(schema.discoveredCompanies.id, leadId)); } };
  const addInbox = async (email: string, via: string, url: string, title: string, conf: number) => {
    const [row] = await db.insert(schema.contacts).values({ workspaceId: ws, discoveredCompanyId: leadId, fullName: `${lead.name} (${email.split("@")[0]})`, title, seniority: "other", contactSource: via, sourceUrl: url, email, confidence: conf, fitScore: 5, fitReasoning: `Found through ${via}. Not published on the company's own website, so it stays unconfirmed (RISKY).` }).onConflictDoNothing().returning();
    if (row) { await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: via.split(" ")[0].toLowerCase(), field: "email_found_risky", value: email, sourceUrl: url, confidence: conf }); await verifyContact(row.id); }
  };

  // 2 · public databases
  const wd = await wikidataContact(lead.name);
  if (wd) {
    await setPhone(wd.phone);
    if (wd.email && !(await haveEmail())) await addInbox(wd.email, "Wikidata (public database)", wd.url, "Public database contact", 0.6);
  }
  // 3 · LinkedIn results (Google quota: paid users only)
  if (tier === "paid" && !(await haveEmail())) {
    const people = await linkedinPeople(lead.name, lead.city ?? lead.region);
    for (const p of people) {
      const { first, last } = splitName(p.fullName);
      const email = o.domain ? applyPattern(o.pattern ?? "first", first, last, o.domain) : null;
      const [row] = await db.insert(schema.contacts).values({
        workspaceId: ws, discoveredCompanyId: leadId, fullName: p.fullName, firstName: first, lastName: last, title: p.title, seniority: seniorityOf(p.title),
        links: [p.url], contactSource: `Google result of a LinkedIn profile (LinkedIn itself was not opened)${email ? "; email: pattern guess" : ""}`, sourceUrl: p.url, confidence: 0.5, fitScore: 6,
        fitReasoning: "Named in a public LinkedIn result as working at this organisation. The email, if any, is a pattern guess.", email,
      }).onConflictDoNothing().returning();
      if (row) { await db.insert(schema.enrichmentRecords).values({ workspaceId: ws, discoveredCompanyId: leadId, contactId: row.id, provider: "google", field: "linkedin", value: p.url, sourceUrl: p.url, confidence: 0.5 }); if (email) await verifyContact(row.id); }
    }
  }
  // 4 · social posts and ads
  if (tier === "paid" && (!(await haveEmail()) || !lead.phone)) {
    const soc = await socialContacts(lead.name, lead.city ?? lead.region);
    await setPhone(soc.phones[0] ? `+${soc.phones[0].phone}` : null);
    if (!(await haveEmail())) for (const e of soc.emails.slice(0, 2)) await addInbox(e.email, "Google result of a social post", e.url, "Published in a social post", 0.5);
  }
}
