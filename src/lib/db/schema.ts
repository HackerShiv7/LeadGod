import { sql } from "drizzle-orm";
import {
  sqliteTable,
  text,
  integer,
  real,
  index,
  uniqueIndex,
} from "drizzle-orm/sqlite-core";

/**
 * LeadGod relational schema (SQLite / libSQL).
 *
 * Tenant isolation: every business table carries `workspaceId`, and every
 * query in src/lib goes through helpers that filter on it.
 * JSON columns are stored as text with `mode: "json"`.
 */

const id = () =>
  text("id")
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID());
const createdAt = () =>
  integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`);
const updatedAt = () =>
  integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .default(sql`(unixepoch() * 1000)`)
    .$onUpdate(() => new Date());
const ts = (name: string) => integer(name, { mode: "timestamp_ms" });
const bool = (name: string) => integer(name, { mode: "boolean" });
const json = <T>(name: string) => text(name, { mode: "json" }).$type<T>();
const ws = () =>
  text("workspace_id")
    .notNull()
    .references(() => workspaces.id, { onDelete: "cascade" });

// ───────────────────────── Identity ─────────────────────────

export const users = sqliteTable("users", {
  id: id(),
  email: text("email").notNull().unique(),
  name: text("name").notNull(),
  passwordHash: text("password_hash").notNull(),
  /** A visitor who entered a URL without signing up. They can run the whole pipeline but cannot send email until they claim the account. */
  isGuest: integer("is_guest", { mode: "boolean" }).notNull().default(false),
  createdAt: createdAt(),
});

export const workspaces = sqliteTable("workspaces", {
  id: id(),
  name: text("name").notNull(),
  productName: text("product_name").notNull().default("LeadGod"),
  createdAt: createdAt(),
});

export const memberships = sqliteTable(
  "memberships",
  {
    id: id(),
    workspaceId: ws(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    role: text("role", { enum: ["owner", "admin", "member"] }).notNull().default("member"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("membership_unique").on(t.workspaceId, t.userId)],
);

export const sessions = sqliteTable(
  "sessions",
  {
    id: id(),
    tokenHash: text("token_hash").notNull().unique(),
    userId: text("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    expiresAt: ts("expires_at").notNull(),
    createdAt: createdAt(),
  },
  (t) => [index("sessions_user").on(t.userId)],
);

// ───────────────────────── Companies ─────────────────────────

export const companies = sqliteTable(
  "companies",
  {
    id: id(),
    workspaceId: ws(),
    name: text("name").notNull(),
    website: text("website").notNull(),
    /** Company master switch. Off = no discovery, no sending, no autopilot. */
    systemEnabled: bool("system_enabled").notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("companies_ws").on(t.workspaceId)],
);

export const companyProfiles = sqliteTable("company_profiles", {
  id: id(),
  workspaceId: ws(),
  companyId: text("company_id")
    .notNull()
    .unique()
    .references(() => companies.id, { onDelete: "cascade" }),
  description: text("description").notNull().default(""),
  productsServices: text("products_services").notNull().default(""),
  targetIndustries: json<string[]>("target_industries").notNull().default([]),
  idealCustomerProfile: text("ideal_customer_profile").notNull().default(""),
  targetCountries: json<string[]>("target_countries").notNull().default([]),
  targetRegions: json<string[]>("target_regions").notNull().default([]),
  companySize: text("company_size").notNull().default(""),
  painPoints: text("pain_points").notNull().default(""),
  uniqueSellingPropositions: text("usps").notNull().default(""),
  competitors: text("competitors").notNull().default(""),
  excludedIndustries: json<string[]>("excluded_industries").notNull().default([]),
  preferredSources: json<string[]>("preferred_sources").notNull().default(["osm"]),
  senderName: text("sender_name").notNull().default(""),
  /** Physical mailing address added to cold emails (CAN-SPAM). */
  postalAddress: text("postal_address").notNull().default(""),
  /** Public scheduling link (Calendly, Cal.com, ...) added to the demo call-to-action. */
  bookingUrl: text("booking_url").notNull().default(""),
  /** Keywords extracted from the company website; used to name segments and plan searches. */
  keywords: json<string[]>("keywords").notNull().default([]),
  updatedAt: updatedAt(),
});

// ───────────────────────── Briefs & discovery ─────────────────────────

export const leadBriefs = sqliteTable(
  "lead_briefs",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    description: text("description").notNull(),
    targetLocation: text("target_location").notNull().default(""),
    targetIndustry: text("target_industry").notNull().default(""),
    companySize: text("company_size").notNull().default(""),
    leadRequirements: text("lead_requirements").notNull().default(""),
    minFitScore: integer("min_fit_score").notNull().default(6),
    dailyLeadTarget: integer("daily_lead_target").notNull().default(10),
    executionMode: text("execution_mode", { enum: ["QUEUE", "RUN_NOW"] }).notNull().default("QUEUE"),
    status: text("status", { enum: ["idle", "queued", "running", "completed", "failed", "awaiting_approval"] })
      .notNull()
      .default("queued"),
    lastRunAt: ts("last_run_at"),
    archived: bool("archived").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("briefs_company").on(t.companyId)],
);

export const discoveryJobs = sqliteTable(
  "discovery_jobs",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    briefId: text("brief_id").references(() => leadBriefs.id, { onDelete: "set null" }),
    kind: text("kind", { enum: ["brief", "exploration", "manual"] }).notNull(),
    provider: text("provider").notNull(),
    status: text("status", {
      enum: ["pending", "awaiting_approval", "running", "completed", "failed", "cancelled"],
    })
      .notNull()
      .default("pending"),
    estimatedCostCents: integer("estimated_cost_cents").notNull().default(0),
    actualCostCents: integer("actual_cost_cents").notNull().default(0),
    approvedAt: ts("approved_at"),
    approvedBy: text("approved_by"),
    resultsCount: integer("results_count").notNull().default(0),
    newCount: integer("new_count").notNull().default(0),
    error: text("error"),
    log: json<string[]>("log").notNull().default([]),
    startedAt: ts("started_at"),
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [index("djobs_company").on(t.companyId, t.createdAt)],
);

export const searchQueries = sqliteTable(
  "search_queries",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    jobId: text("job_id").references(() => discoveryJobs.id, { onDelete: "cascade" }),
    briefId: text("brief_id").references(() => leadBriefs.id, { onDelete: "set null" }),
    provider: text("provider").notNull(),
    query: text("query").notNull(),
    params: json<Record<string, unknown>>("params").notNull().default({}),
    rationale: text("rationale").notNull().default(""),
    generatedBy: text("generated_by").notNull().default("ai"),
    status: text("status", { enum: ["pending", "running", "completed", "failed"] }).notNull().default("pending"),
    resultsCount: integer("results_count").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("squeries_job").on(t.jobId)],
);

export const discoveredCompanies = sqliteTable(
  "discovered_companies",
  {
    id: id(),
    workspaceId: ws(),
    /** The seller company this lead was discovered for. */
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    briefId: text("brief_id").references(() => leadBriefs.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    domain: text("domain"),
    website: text("website"),
    phone: text("phone"),
    address: text("address"),
    city: text("city"),
    region: text("region"),
    country: text("country"),
    lat: real("lat"),
    /** Straight-line distance in km from the place the search was started at, so the nearest results can be shown first. */
    distanceKm: real("distance_km"),
    lon: real("lon"),
    industry: text("industry"),
    description: text("description"),
    employeeEstimate: text("employee_estimate"),
    source: text("source").notNull(),
    sourceRef: text("source_ref").notNull(),
    sourceUrl: text("source_url"),
    isDemo: bool("is_demo").notNull().default(false),
    jobId: text("job_id").references(() => discoveryJobs.id, { onDelete: "set null" }),
    queryId: text("query_id").references(() => searchQueries.id, { onDelete: "set null" }),
    status: text("status", {
      enum: ["new", "analyzed", "enriched", "qualified", "disqualified", "error"],
    })
      .notNull()
      .default("new"),
    fitScore: integer("fit_score"),
    fitReasoning: text("fit_reasoning"),
    analyzedAt: ts("analyzed_at"),
    lastError: text("last_error"),
    firstDiscoveredAt: createdAt(),
    lastSeenAt: ts("last_seen_at"),
  },
  (t) => [
    uniqueIndex("dc_source_unique").on(t.companyId, t.source, t.sourceRef),
    index("dc_domain").on(t.companyId, t.domain),
    index("dc_status").on(t.workspaceId, t.status),
  ],
);

export const buyingSignals = sqliteTable(
  "buying_signals",
  {
    id: id(),
    workspaceId: ws(),
    discoveredCompanyId: text("discovered_company_id")
      .notNull()
      .references(() => discoveredCompanies.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    name: text("name").notNull(),
    evidence: text("evidence").notNull(),
    sourceUrl: text("source_url").notNull(),
    confidence: real("confidence").notNull(),
    whyItMatters: text("why_it_matters").notNull(),
    detectedAt: createdAt(),
  },
  (t) => [uniqueIndex("signal_unique").on(t.discoveredCompanyId, t.type)],
);

export const contacts = sqliteTable(
  "contacts",
  {
    id: id(),
    workspaceId: ws(),
    discoveredCompanyId: text("discovered_company_id")
      .notNull()
      .references(() => discoveredCompanies.id, { onDelete: "cascade" }),
    fullName: text("full_name").notNull(),
    firstName: text("first_name").notNull().default(""),
    lastName: text("last_name").notNull().default(""),
    title: text("title").notNull().default(""),
    seniority: text("seniority").notNull().default("other"),
    bio: text("bio").notNull().default(""),
    links: json<string[]>("links").notNull().default([]),
    expertise: json<string[]>("expertise").notNull().default([]),
    businessContext: text("business_context").notNull().default(""),
    contactSource: text("contact_source").notNull(),
    sourceUrl: text("source_url"),
    audienceSize: integer("audience_size"),
    fitScore: integer("fit_score"),
    fitReasoning: text("fit_reasoning"),
    confidence: real("confidence").notNull().default(0.5),
    email: text("email"),
    emailStatus: text("email_status", { enum: ["VERIFIED", "RISKY", "GUESS", "INVALID", "UNKNOWN"] })
      .notNull()
      .default("UNKNOWN"),
    isDemo: bool("is_demo").notNull().default(false),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [
    uniqueIndex("contact_unique").on(t.discoveredCompanyId, t.fullName),
    index("contacts_ws").on(t.workspaceId),
    index("contacts_email").on(t.workspaceId, t.email),
  ],
);

export const enrichmentRecords = sqliteTable(
  "enrichment_records",
  {
    id: id(),
    workspaceId: ws(),
    discoveredCompanyId: text("discovered_company_id").references(() => discoveredCompanies.id, {
      onDelete: "cascade",
    }),
    contactId: text("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
    provider: text("provider").notNull(),
    field: text("field").notNull(),
    value: text("value").notNull(),
    sourceUrl: text("source_url"),
    confidence: real("confidence").notNull().default(0.5),
    createdAt: createdAt(),
  },
  (t) => [index("enrich_contact").on(t.contactId)],
);

export const emailVerifications = sqliteTable(
  "email_verifications",
  {
    id: id(),
    workspaceId: ws(),
    contactId: text("contact_id").references(() => contacts.id, { onDelete: "cascade" }),
    email: text("email").notNull(),
    status: text("status", { enum: ["VERIFIED", "RISKY", "GUESS", "INVALID"] }).notNull(),
    deliverable: bool("deliverable").notNull().default(false),
    mxHost: text("mx_host"),
    mxProvider: text("mx_provider"),
    pattern: text("pattern"),
    method: text("method").notNull(),
    provider: text("provider").notNull(),
    catchAll: bool("catch_all"),
    details: json<Record<string, unknown>>("details").notNull().default({}),
    verifiedAt: createdAt(),
  },
  (t) => [index("verif_contact").on(t.contactId), index("verif_email").on(t.workspaceId, t.email)],
);

// ───────────────────────── Mailboxes ─────────────────────────

export const emailAccounts = sqliteTable(
  "email_accounts",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id").references(() => companies.id, { onDelete: "set null" }),
    provider: text("provider", { enum: ["gmail", "microsoft", "smtp", "dryrun"] }).notNull(),
    email: text("email").notNull(),
    displayName: text("display_name").notNull().default(""),
    /** AES-256-GCM encrypted JSON (tokens or SMTP/IMAP credentials). Never sent to the client. */
    credentialsEnc: text("credentials_enc"),
    dailyLimit: integer("daily_limit").notNull().default(30),
    hourlyLimit: integer("hourly_limit").notNull().default(10),
    officeHoursStart: text("office_hours_start").notNull().default("09:00"),
    officeHoursEnd: text("office_hours_end").notNull().default("17:00"),
    timezone: text("timezone").notNull().default("America/New_York"),
    sendDays: json<number[]>("send_days").notNull().default([1, 2, 3, 4, 5]),
    status: text("status", { enum: ["active", "error", "disconnected"] }).notNull().default("active"),
    lastError: text("last_error"),
    lastSyncAt: ts("last_sync_at"),
    syncCursor: text("sync_cursor"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("mailbox_unique").on(t.workspaceId, t.email)],
);

// ───────────────────────── Campaigns ─────────────────────────

export const CAMPAIGN_STATUSES = [
  "draft",
  "pending_approval",
  "approved",
  "scheduled",
  "active",
  "paused",
  "completed",
  "failed",
] as const;

export const campaigns = sqliteTable(
  "campaigns",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id")
      .notNull()
      .references(() => companies.id, { onDelete: "cascade" }),
    briefId: text("brief_id").references(() => leadBriefs.id, { onDelete: "set null" }),
    name: text("name").notNull(),
    status: text("status", { enum: CAMPAIGN_STATUSES }).notNull().default("draft"),
    emailAccountId: text("email_account_id").references(() => emailAccounts.id, { onDelete: "set null" }),
    dailyLimit: integer("daily_limit").notNull().default(20),
    tone: text("tone").notNull().default("friendly, direct"),
    cta: text("cta").notNull().default("Worth a 15-minute call next week?"),
    followUpDelays: json<number[]>("follow_up_delays").notNull().default([0, 3, 5]),
    allowRisky: bool("allow_risky").notNull().default(false),
    approvedAt: ts("approved_at"),
    approvedBy: text("approved_by"),
    startedAt: ts("started_at"),
    pausedAt: ts("paused_at"),
    completedAt: ts("completed_at"),
    failureReason: text("failure_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [index("campaigns_company").on(t.companyId, t.status)],
);

export const campaignLeads = sqliteTable(
  "campaign_leads",
  {
    id: id(),
    workspaceId: ws(),
    campaignId: text("campaign_id")
      .notNull()
      .references(() => campaigns.id, { onDelete: "cascade" }),
    contactId: text("contact_id")
      .notNull()
      .references(() => contacts.id, { onDelete: "cascade" }),
    status: text("status", {
      enum: [
        "draft",
        "pending_approval",
        "approved",
        "active",
        "completed",
        "replied",
        "bounced",
        "unsubscribed",
        "stopped",
        "blocked",
      ],
    })
      .notNull()
      .default("draft"),
    currentStep: integer("current_step").notNull().default(0),
    nextSendAt: ts("next_send_at"),
    addedBy: text("added_by", { enum: ["user", "autopilot"] }).notNull().default("user"),
    blockedReason: text("blocked_reason"),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
  (t) => [uniqueIndex("cl_unique").on(t.campaignId, t.contactId), index("cl_next").on(t.status, t.nextSendAt)],
);

export const emailSequences = sqliteTable(
  "email_sequences",
  {
    id: id(),
    workspaceId: ws(),
    campaignLeadId: text("campaign_lead_id")
      .notNull()
      .references(() => campaignLeads.id, { onDelete: "cascade" }),
    step: integer("step").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    delayDays: integer("delay_days").notNull().default(0),
    generatedBy: text("generated_by", { enum: ["ai", "demo", "user"] }).notNull(),
    model: text("model"),
    generatedAt: createdAt(),
    editedAt: ts("edited_at"),
  },
  (t) => [uniqueIndex("seq_unique").on(t.campaignLeadId, t.step)],
);

export const conversations = sqliteTable(
  "conversations",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id").references(() => companies.id, { onDelete: "cascade" }),
    contactId: text("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    emailAccountId: text("email_account_id").references(() => emailAccounts.id, { onDelete: "set null" }),
    campaignLeadId: text("campaign_lead_id").references(() => campaignLeads.id, { onDelete: "set null" }),
    subject: text("subject").notNull(),
    counterpartEmail: text("counterpart_email").notNull(),
    classification: text("classification"),
    needsAttention: bool("needs_attention").notNull().default(false),
    escalated: bool("escalated").notNull().default(false),
    escalationReason: text("escalation_reason"),
    status: text("status", { enum: ["open", "closed"] }).notNull().default("open"),
    lastMessageAt: ts("last_message_at"),
    createdAt: createdAt(),
  },
  (t) => [index("conv_ws").on(t.workspaceId, t.lastMessageAt)],
);

export const emailMessages = sqliteTable(
  "email_messages",
  {
    id: id(),
    workspaceId: ws(),
    campaignLeadId: text("campaign_lead_id").references(() => campaignLeads.id, { onDelete: "set null" }),
    conversationId: text("conversation_id").references(() => conversations.id, { onDelete: "set null" }),
    emailAccountId: text("email_account_id").references(() => emailAccounts.id, { onDelete: "set null" }),
    contactId: text("contact_id").references(() => contacts.id, { onDelete: "set null" }),
    direction: text("direction", { enum: ["outbound", "inbound"] }).notNull().default("outbound"),
    kind: text("kind", { enum: ["sequence", "reply"] }).notNull().default("sequence"),
    step: integer("step"),
    toEmail: text("to_email").notNull(),
    fromEmail: text("from_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    status: text("status", {
      enum: ["queued", "sending", "sent", "simulated", "failed", "bounced", "blocked", "cancelled", "received"],
    })
      .notNull()
      .default("queued"),
    scheduledFor: ts("scheduled_for"),
    sentAt: ts("sent_at"),
    attempts: integer("attempts").notNull().default(0),
    lastError: text("last_error"),
    providerMessageId: text("provider_message_id"),
    messageIdHeader: text("message_id_header"),
    inReplyTo: text("in_reply_to"),
    threadId: text("thread_id"),
    idempotencyKey: text("idempotency_key").notNull().unique(),
    createdAt: createdAt(),
  },
  (t) => [
    index("msg_queue").on(t.status, t.scheduledFor),
    index("msg_account_day").on(t.emailAccountId, t.sentAt),
    index("msg_conv").on(t.conversationId),
  ],
);

export const REPLY_CLASSES = [
  "interested",
  "meeting_request",
  "question",
  "not_interested",
  "referral",
  "out_of_office",
  "unsubscribe",
  "other",
] as const;
export type ReplyClass = (typeof REPLY_CLASSES)[number];

export const replies = sqliteTable(
  "replies",
  {
    id: id(),
    workspaceId: ws(),
    conversationId: text("conversation_id")
      .notNull()
      .references(() => conversations.id, { onDelete: "cascade" }),
    emailMessageId: text("email_message_id").references(() => emailMessages.id, { onDelete: "set null" }),
    fromEmail: text("from_email").notNull(),
    subject: text("subject").notNull(),
    body: text("body").notNull(),
    receivedAt: ts("received_at").notNull(),
    classification: text("classification", { enum: REPLY_CLASSES }).notNull(),
    confidence: real("confidence").notNull().default(0.5),
    classifiedBy: text("classified_by").notNull(),
    sensitive: bool("sensitive").notNull().default(false),
    sensitiveReason: text("sensitive_reason"),
    suggestedDraft: text("suggested_draft"),
    draftStatus: text("draft_status", { enum: ["none", "suggested", "approved", "sent", "dismissed"] })
      .notNull()
      .default("none"),
    providerMessageId: text("provider_message_id").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("reply_unique").on(t.workspaceId, t.providerMessageId)],
);

export const suppressionList = sqliteTable(
  "suppression_list",
  {
    id: id(),
    workspaceId: ws(),
    value: text("value").notNull(),
    kind: text("kind", { enum: ["email", "domain"] }).notNull(),
    reason: text("reason", { enum: ["unsubscribe", "bounce", "manual", "complaint", "invalid"] }).notNull(),
    source: text("source").notNull().default("manual"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("suppression_unique").on(t.workspaceId, t.value)],
);

// ───────────────────────── Automation ─────────────────────────

export const autopilotSettings = sqliteTable("autopilot_settings", {
  id: id(),
  workspaceId: ws(),
  companyId: text("company_id")
    .notNull()
    .unique()
    .references(() => companies.id, { onDelete: "cascade" }),
  enabled: bool("enabled").notNull().default(false),
  runHour: integer("run_hour").notNull().default(10),
  timezone: text("timezone").notNull().default("America/New_York"),
  dailyLeadLimit: integer("daily_lead_limit").notNull().default(5),
  minFitScore: integer("min_fit_score").notNull().default(7),
  targetCampaignIds: json<string[]>("target_campaign_ids").notNull().default([]),
  freshCopy: bool("fresh_copy").notNull().default(true),
  digestEmail: text("digest_email").notNull().default(""),
  /** When on, autopilot prepares leads but a human still approves each send. */
  manualApproval: bool("manual_approval").notNull().default(true),
  discoveryEnabled: bool("discovery_enabled").notNull().default(true),
  lastRunAt: ts("last_run_at"),
  updatedAt: updatedAt(),
});

/** A user rating a lead good or bad. Used to skip rejected companies and to guide the relevance check. */
export const leadFeedback = sqliteTable("lead_feedback", {
  id: id(),
  workspaceId: ws(),
  companyId: text("company_id").notNull(),
  discoveredCompanyId: text("discovered_company_id").notNull(),
  name: text("name").notNull(),
  domain: text("domain"),
  verdict: text("verdict").notNull(), // good | bad
  reason: text("reason"),
  createdAt: createdAt(),
});

/** Map search answers kept for a week, so the same search (same place, same business type) is instant the next time. */
export const overpassCache = sqliteTable("overpass_cache", {
  key: text("key").primaryKey(),
  body: text("body").notNull(),
  createdAt: integer("created_at").notNull(),
});

export const scheduledJobs = sqliteTable(
  "scheduled_jobs",
  {
    id: id(),
    workspaceId: text("workspace_id").references(() => workspaces.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    payload: json<Record<string, unknown>>("payload").notNull().default({}),
    status: text("status", { enum: ["pending", "running", "done", "failed", "cancelled"] })
      .notNull()
      .default("pending"),
    runAt: ts("run_at").notNull(),
    attempts: integer("attempts").notNull().default(0),
    maxAttempts: integer("max_attempts").notNull().default(3),
    lastError: text("last_error"),
    idempotencyKey: text("idempotency_key").unique(),
    lockedAt: ts("locked_at"),
    lockedBy: text("locked_by"),
    finishedAt: ts("finished_at"),
    createdAt: createdAt(),
  },
  (t) => [index("jobs_due").on(t.status, t.runAt)],
);

export const dailyDigests = sqliteTable(
  "daily_digests",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id").references(() => companies.id, { onDelete: "cascade" }),
    kind: text("kind", { enum: ["company", "global"] }).notNull(),
    date: text("date").notNull(),
    data: json<Record<string, unknown>>("data").notNull(),
    sentTo: text("sent_to"),
    sentAt: ts("sent_at"),
    sendError: text("send_error"),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("digest_unique").on(t.workspaceId, t.kind, t.date, t.companyId)],
);

export const activityLogs = sqliteTable(
  "activity_logs",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id").references(() => companies.id, { onDelete: "cascade" }),
    type: text("type").notNull(),
    message: text("message").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    meta: json<Record<string, unknown>>("meta").notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("activity_ws").on(t.workspaceId, t.createdAt), index("activity_type").on(t.workspaceId, t.type)],
);

export const providerUsage = sqliteTable(
  "provider_usage",
  {
    id: id(),
    workspaceId: ws(),
    provider: text("provider").notNull(),
    operation: text("operation").notNull(),
    units: integer("units").notNull().default(1),
    costCents: integer("cost_cents").notNull().default(0),
    jobId: text("job_id"),
    createdAt: createdAt(),
  },
  (t) => [index("usage_ws").on(t.workspaceId, t.createdAt)],
);

export const auditLogs = sqliteTable(
  "audit_logs",
  {
    id: id(),
    workspaceId: ws(),
    actorType: text("actor_type", { enum: ["user", "system", "autopilot"] }).notNull(),
    actorId: text("actor_id"),
    action: text("action").notNull(),
    entityType: text("entity_type"),
    entityId: text("entity_id"),
    meta: json<Record<string, unknown>>("meta").notNull().default({}),
    createdAt: createdAt(),
  },
  (t) => [index("audit_ws").on(t.workspaceId, t.createdAt)],
);

/** Workspace-level encrypted API keys (override .env per workspace). */
export const providerCredentials = sqliteTable(
  "provider_credentials",
  {
    id: id(),
    workspaceId: ws(),
    provider: text("provider").notNull(),
    keyEnc: text("key_enc").notNull(),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("provcred_unique").on(t.workspaceId, t.provider)],
);

// ───────────────────────── Agent pipeline runs ─────────────────────────

export type AgentStep = {
  key: "read_site" | "competitors" | "audience" | "campaign" | "segments" | "prospects" | "people" | "emails" | "demos" | "research" | "icp";
  label: string;
  status: "pending" | "running" | "done" | "skipped" | "failed";
  /** One-line result shown in the UI. */
  detail: string;
  /** Where the output came from: AI model, a deterministic fallback, or a real public source. */
  by?: "ai" | "heuristic" | "public-web" | "demo";
  items?: string[];
  /** Short tags shown as chips (keywords, segment names). */
  chips?: string[];
  /** Structured results for the UI, e.g. per-segment counts. */
  data?: Record<string, unknown>;
};

export const agentRuns = sqliteTable("agent_runs", {
  id: id(),
  workspaceId: ws(),
  companyId: text("company_id").notNull().references(() => companies.id, { onDelete: "cascade" }),
  status: text("status", { enum: ["running", "done", "failed"] }).notNull().default("running"),
  input: json<{ location: string; bookingUrl: string; industry?: string; auto?: boolean }>("input").notNull(),
  steps: json<AgentStep[]>("steps").notNull().default([]),
  createdAt: createdAt(),
  updatedAt: updatedAt(),
});

/** Saved AI answers for questions that repeat (the same market, the same businesses), so a repeat costs no tokens. */
export const aiCache = sqliteTable("ai_cache", {
  key: text("key").primaryKey(),
  value: text("value").notNull(),
  model: text("model").notNull().default(""),
  expiresAt: integer("expires_at").notNull(),
  createdAt: createdAt(),
});

// ───────────────────────── Demo pages ─────────────────────────

/** One public demo page per company, served at /d/<slug> or <slug>.<DEMO_BASE_DOMAIN>. Content comes from the company profile. */
export const demoPages = sqliteTable(
  "demo_pages",
  {
    id: id(),
    workspaceId: ws(),
    companyId: text("company_id").notNull().unique().references(() => companies.id, { onDelete: "cascade" }),
    slug: text("slug").notNull().unique(),
    headline: text("headline").notNull(),
    summary: text("summary").notNull().default(""),
    bullets: json<string[]>("bullets").notNull().default([]),
    contactName: text("contact_name").notNull().default(""),
    contactEmail: text("contact_email").notNull().default(""),
    contactPhone: text("contact_phone").notNull().default(""),
    enabled: integer("enabled", { mode: "boolean" }).notNull().default(true),
    createdAt: createdAt(),
    updatedAt: updatedAt(),
  },
);

/** A visitor of a demo page asking for a demo. These are the page owner's inbound leads. */
export const demoRequests = sqliteTable(
  "demo_requests",
  {
    id: id(),
    workspaceId: ws(),
    demoPageId: text("demo_page_id").notNull().references(() => demoPages.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    email: text("email").notNull(),
    phone: text("phone").notNull().default(""),
    message: text("message").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [index("demo_requests_page").on(t.demoPageId)],
);

// ───────────────────────── Prepaid wallet ─────────────────────────

/** Prepaid balance in paise (1 INR = 100 paise). Integers only, so there is no rounding drift. */
export const wallets = sqliteTable("wallets", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  balancePaise: integer("balance_paise").notNull().default(0),
  updatedAt: updatedAt(),
});

/** Append-only ledger. `ref` is unique per workspace, which makes every credit and debit idempotent. */
export const walletTransactions = sqliteTable(
  "wallet_transactions",
  {
    id: id(),
    workspaceId: ws(),
    kind: text("kind", { enum: ["topup", "charge", "refund"] }).notNull(),
    amountPaise: integer("amount_paise").notNull(),
    balanceAfterPaise: integer("balance_after_paise").notNull(),
    ref: text("ref").notNull(),
    note: text("note").notNull().default(""),
    createdAt: createdAt(),
  },
  (t) => [uniqueIndex("wallet_tx_ref").on(t.workspaceId, t.ref), index("wallet_tx_ws").on(t.workspaceId, t.createdAt)],
);

export const paymentOrders = sqliteTable(
  "payment_orders",
  {
    /** Our order id, also sent to Cashfree as order_id. */
    id: text("id").primaryKey(),
    workspaceId: ws(),
    userId: text("user_id").notNull(),
    amountPaise: integer("amount_paise").notNull(),
    status: text("status", { enum: ["created", "paid", "failed"] }).notNull().default("created"),
    /** razorpay | cashfree. For Razorpay, paymentSessionId holds the Razorpay order id. */
    gateway: text("gateway").notNull().default("cashfree"),
    paymentSessionId: text("payment_session_id"),
    createdAt: createdAt(),
    paidAt: ts("paid_at"),
  },
  (t) => [index("payment_orders_ws").on(t.workspaceId, t.createdAt)],
);

// ───────────────────────── WhatsApp ─────────────────────────

/** The user's own WhatsApp Business number (Meta Cloud API). The access token is stored encrypted and never reaches the browser. */
export const whatsappAccounts = sqliteTable("whatsapp_accounts", {
  workspaceId: text("workspace_id").primaryKey().references(() => workspaces.id, { onDelete: "cascade" }),
  phoneNumberId: text("phone_number_id").notNull(),
  displayNumber: text("display_number").notNull().default(""),
  tokenEnc: text("token_enc").notNull(),
  templateName: text("template_name").notNull().default(""),
  templateLang: text("template_lang").notNull().default("en"),
  status: text("status", { enum: ["active", "error"] }).notNull().default("active"),
  lastError: text("last_error"),
  createdAt: createdAt(),
});

export const whatsappMessages = sqliteTable(
  "whatsapp_messages",
  {
    id: id(),
    workspaceId: ws(),
    discoveredCompanyId: text("discovered_company_id").references(() => discoveredCompanies.id, { onDelete: "set null" }),
    toPhone: text("to_phone").notNull(),
    templateName: text("template_name").notNull(),
    params: json<string[]>("params").notNull().default([]),
    status: text("status", { enum: ["sent", "failed"] }).notNull(),
    providerMessageId: text("provider_message_id"),
    error: text("error"),
    costPaise: integer("cost_paise").notNull().default(0),
    createdAt: createdAt(),
  },
  (t) => [index("wa_msgs_ws").on(t.workspaceId, t.createdAt), index("wa_msgs_phone").on(t.workspaceId, t.toPhone)],
);
