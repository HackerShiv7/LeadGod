ROLE: SENIOR PRODUCT DESIGNER, UI/UX ARCHITECT & FULL-STACK AI ENGINEER

Act as a world-class Senior UI/UX Designer, Product Architect, and Senior Full-Stack Engineer. You have expertise in building premium SaaS products, AI automation platforms, sales intelligence systems, and autonomous agent workflows.

Your task is to design and develop a complete AI-powered lead generation and sales automation platform.

Working product name: LeadGod (keep the name configurable).

1. PROJECT REFERENCES

Study these three references carefully before implementation.

Main Website Design Reference

https://explee.com

Use Explee as the primary inspiration for:

Marketing website layout.
Visual hierarchy.
Hero section.
Typography.
Navigation.
Landing page structure.
Conversion-focused CTA placement.
Product storytelling.
Spacing and visual simplicity.
Overall user experience.

Do not copy its branding, assets, or proprietary code. Create an original visual identity inspired by its design principles.

Technical Reference 1

https://github.com/ethanplusai/sellbird

Study its architecture and relevant implementation for:

Local-first operation.
Lead discovery.
Email verification.
Campaign generation.
Approval-controlled sending.
Email integrations.
Reply handling.
Sending safeguards.
Technical Reference 2

https://github.com/cmn-labs/autogtm

Study its architecture and relevant implementation for:

Multi-company management.
Company profiles.
Lead briefs.
Scheduled discovery.
AI enrichment.
Campaign management.
Autopilot.
Daily digests.
Automated lead processing.

IMPORTANT: Inspect the repositories, README files, dependencies, source code, database schemas, and licenses before deciding what to reuse. Both repositories may have AGPL-3.0 obligations. Respect their licenses and do not blindly copy code.

2. PRODUCT VISION

Build an AI-powered sales operating system that can:

Understand what a business sells.
Discover companies that need its products or services.
Identify relevant buying signals.
Find the actual decision-makers.
Research and enrich their professional information.
Discover and verify business email addresses.
Generate personalised cold email sequences.
Create campaigns for approval.
Send approved emails through connected mailboxes.
Monitor and classify replies.
Draft appropriate responses.
Manage follow-ups and sales activity.
Run scheduled discovery and controlled Autopilot workflows.

The product should support multiple companies from one workspace.

It should work locally by default, with optional cloud deployment.

Human approval must be the default before outbound emails are sent.

3. DESIGN SYSTEM AND UI/UX

Design a premium, modern, minimal SaaS experience.

Marketing website:

Inspired by Explee.
Clean, spacious layout.
Strong typography.
Conversion-focused hero section.
Beautiful product previews.
Minimal navigation.
Strong CTA buttons.
Responsive design.
Professional animations.

Application dashboard:

Premium dark interface with optional light mode.
Dark navy/charcoal surfaces.
Subtle violet/blue accent colors.
Clean typography.
Consistent spacing.
Rounded cards.
Subtle borders.
Professional charts.
Responsive sidebar.
Excellent empty states.
Loading skeletons.
Clear success/error states.

Avoid:

Generic AI-generated SaaS appearance.
Excessive gradients.
Too many cards.
Unnecessary animations.
Cluttered dashboards.
Oversized typography everywhere.
Fake analytics and placeholder functionality presented as real data.

Use reusable components and a consistent design system.

4. MARKETING WEBSITE

Build a complete public-facing website.

Navigation
Logo.
Product.
How it works.
Features.
Pricing.
Documentation.
Sign in.
Get started.
Hero section

Headline:

"Your AI Sales Team. Finding Customers 24/7."

Subheadline:

"Discover the right companies, find decision-makers, write personalised outreach, and manage conversations automatically."

Primary CTA: "Find My Leads"

Secondary CTA: "See How It Works"

Include a website URL input.

Website sections
Hero.
Product dashboard preview.
How it works.
AI discovery.
Buying signal intelligence.
Decision-maker enrichment.
Personalised outreach.
AI reply management.
Autopilot.
Analytics.
Integrations.
Pricing.
FAQs.
Final CTA.
Footer.

Make the website responsive and SEO-friendly.

5. APPLICATION NAVIGATION

Create the following modules:

Overview
Companies
Company Profiles
Lead Briefs
Lead Discovery
Leads
People & Enrichment
Buying Signals
Email Verification
Campaigns
Email Outbox
Conversations
Autopilot
Analytics
Daily Reports
Integrations
Settings

Use proper navigation, breadcrumbs, filters, search, pagination, and contextual actions.

6. COMPANY PROFILE MANAGEMENT

Allow users to manage multiple companies.

Each company profile should include:

Company name.
Website.
Business description.
Products and services.
Target industries.
Ideal customer profile.
Target countries.
Target regions.
Company size.
Customer pain points.
Unique selling propositions.
Competitors.
Excluded industries.
Preferred lead sources.
Connected email accounts.

The AI should use this context when generating search queries, qualifying leads, and writing emails.

7. LEAD BRIEF MANAGEMENT

Users should be able to create natural-language lead briefs.

Example:

"Find dental clinics in the United States with 5–30 employees that do not offer online appointment booking. Identify the owner or practice manager."

Each brief should support:

Brief name.
Natural-language description.
Target location.
Target industry.
Company size.
Lead requirements.
Minimum fit score.
Daily lead target.
Execution mode.

Execution modes:

QUEUE: The brief waits for scheduled processing.

RUN NOW: Starts discovery immediately.

Display brief execution status and processing history.

8. AI LEAD DISCOVERY ENGINE

Implement a modular discovery architecture.

Sources:

OpenStreetMap.
Exa search.
Configurable additional providers.

Requirements:

Generate discovery queries using company context and lead briefs.
Discover relevant businesses and websites.
Extract company information.
Remove duplicates.
Track source provenance.
Record discovery timestamps.
Estimate search costs before paid searches.
Require approval before running paid searches when appropriate.
Maintain a discovery history.

Support exploration mode when no new briefs exist.

Exploration should generate new relevant discovery queries based on the company profile.

9. BUYING SIGNAL ENGINE

Analyze publicly available company websites.

Identify signals such as:

Missing online booking.
Missing contact forms.
Poor website experience.
Relevant hiring activity.
Advertising activity.
Missing business services.
Expansion signals.
Technology gaps.

Each signal should include:

Signal name.
Evidence.
Source URL.
Discovery date.
Confidence.
Explanation of why it matters.

Do not invent signals or present assumptions as verified facts.

10. AI ENRICHMENT ENGINE

Identify decision-makers using publicly available professional and company information.

Support:

Owners.
Founders.
CEOs.
Directors.
Managers.
Department heads.

Maximum two relevant contacts per company by default.

Enrichment fields:

Full name.
Job title.
Company.
Professional biography.
Public professional links.
Relevant expertise.
Business context.
Contact source.
Audience size, where publicly available and relevant.
Fit score from 1 to 10.
Fit score reasoning.

Maintain source provenance and confidence.

Do not fabricate identities, professional profiles, or contact information.

11. EMAIL VERIFICATION ENGINE

Implement a dedicated email verification module.

Statuses:

VERIFIED.
RISKY.
GUESS.
INVALID.

Support:

Domain and MX checks.
Email pattern analysis.
Configurable verification providers.
Verification timestamps.
Verification source.
Deliverability status.

Only verified deliverable addresses should be eligible for campaign sending.

Never send to invalid or suppressed addresses.

12. AI EMAIL COPYWRITING ENGINE

Generate personalised email sequences for each lead.

Use:

Company profile.
Lead brief.
Company website.
Buying signals.
Decision-maker biography.
Relevant professional expertise.
Business pain points.

Email sequence:

Initial outreach.
First follow-up.
Second follow-up.

Email writing requirements:

Short.
Human-sounding.
Relevant.
Specific.
Professional.
No fabricated familiarity.
No unsupported claims.
No generic mass-email templates.

Allow users to edit:

Subject.
Email body.
Sequence steps.
Sending delay.
Tone.
CTA.

Include an AI regenerate option.

13. CAMPAIGN MANAGEMENT

Every discovered lead should be eligible for a draft campaign.

Campaign statuses:

Draft.
Pending Approval.
Approved.
Scheduled.
Active.
Paused.
Completed.
Failed.

Create a campaign review screen.

Before starting a campaign, show:

Lead details.
Decision-maker.
Email verification status.
Buying signals.
Fit score.
Generated email sequence.
Sending account.
Daily sending limit.
Follow-up schedule.

The user must explicitly click:

"Create and Start Campaign"

Do not silently activate campaigns.

14. EMAIL SENDING INTEGRATIONS

Support:

Gmail OAuth.
Microsoft 365 OAuth.
SMTP.

Implement:

Secure credential storage.
Sending queues.
Daily limits.
Office-hour scheduling.
Retry handling.
Bounce tracking.
Message IDs.
Sending logs.
Provider rate limits.

Include unsubscribe and suppression handling.

Respect applicable anti-spam, privacy, and email provider requirements.

Never send to unsubscribed contacts.

15. REPLY MANAGEMENT

Build an intelligent unified inbox.

Classify replies into:

Interested.
Meeting Request.
Question.
Not Interested.
Referral.
Out of Office.
Unsubscribe.
Other.

Features:

Reply detection.
Conversation threading.
AI reply suggestions.
Editable draft responses.
Human approval.
Automatic out-of-office handling.
Immediate unsubscribe suppression.
Escalation for sensitive conversations.

Never let AI autonomously respond to ambiguous, sensitive, legal, or high-risk messages.

16. AUTOPILOT

Build a configurable Autopilot system.

Settings:

Company master switch.
Autopilot enabled/disabled.
Daily execution schedule.
Default schedule: 10 AM ET.
Daily lead limit.
Minimum fit score.
Target campaigns.
Fresh-copy regeneration.
Digest email.
Manual approval mode.

Fresh-copy mode:

Regenerate the email sequence against the latest available lead biography and expertise immediately before adding it to an approved sending workflow.

Autopilot must respect:

Verification requirements.
Suppression lists.
Unsubscribe status.
Sending limits.
Campaign constraints.
Provider restrictions.

Provide a complete audit log.

17. DAILY DIGESTS AND ANALYTICS

Build two digest types.

Company-level Autopilot digest:

Leads discovered.
Leads qualified.
Leads added.
Campaigns updated.
Emails sent.
Errors requiring attention.

Global discovery digest:

Total leads discovered.
Emails sent.
Delivery statistics.
Replies.
Interested leads.
Meetings generated.

Analytics dashboard:

Discovery trends.
Lead qualification rates.
Email delivery rates.
Reply rates.
Positive reply rates.
Campaign performance.
Company comparisons.
Daily and weekly trends.

Only display metrics derived from actual stored events.

18. RECOMMENDED TECH STACK

First inspect the existing repository and reference projects.

Prefer the following stack unless the existing project provides a strong reason to use alternatives:

Frontend:

Next.js.
React.
TypeScript.
Tailwind CSS.
shadcn/ui.
Lucide icons.
Recharts.

Backend:

Next.js API or FastAPI.
PostgreSQL.
Prisma or SQLAlchemy.
Redis.
Background job processing.

AI:

OpenAI API.
Configurable model providers.
Structured outputs.
Tool-based AI orchestration.

Discovery:

Exa.
OpenStreetMap.
Website extraction services.

Email:

Gmail API.
Microsoft Graph.
SMTP.

Scheduling:

Inngest, Celery, or equivalent.

Local-first:

Docker Compose.
Environment-based configuration.
Local database and worker services.
19. DATABASE DESIGN

Create appropriate relational models.

At minimum:

Users.
Workspaces.
Companies.
CompanyProfiles.
LeadBriefs.
DiscoveryJobs.
SearchQueries.
DiscoveredCompanies.
BuyingSignals.
Contacts.
EnrichmentRecords.
EmailVerifications.
Campaigns.
CampaignLeads.
EmailSequences.
EmailMessages.
Conversations.
Replies.
SuppressionLists.
EmailAccounts.
AutopilotSettings.
ScheduledJobs.
DailyDigests.
ActivityLogs.
ProviderUsage.
AuditLogs.

Use proper foreign keys, indexes, timestamps, uniqueness constraints, and tenant isolation.

20. SECURITY AND RELIABILITY

Implement:

Authentication.
Authorization.
Workspace isolation.
Secure OAuth.
Encrypted credentials.
Environment secrets.
Input validation.
API rate limiting.
Background job retries.
Idempotent processing.
Audit logging.
Data deletion.
Suppression enforcement.
Human approval for outbound campaigns.

Never expose API keys or email credentials to the frontend.

21. IMPLEMENTATION WORKFLOW

Work in the following order:

PHASE 1 — RESEARCH

Inspect the existing project.
Study all three reference projects.
Identify reusable architecture.
Review licensing.
Produce a concise implementation plan.

PHASE 2 — DESIGN

Establish design tokens.
Build the marketing website.
Build the application shell.
Create responsive navigation.
Build reusable components.
Create realistic empty states and loading states.

PHASE 3 — CORE APPLICATION

Authentication.
Multi-company workspaces.
Company profiles.
Lead briefs.
Database architecture.

PHASE 4 — AI PIPELINE

Discovery.
Buying signals.
Enrichment.
Fit scoring.
Email verification.

PHASE 5 — OUTREACH

Email generation.
Campaign editor.
Approval workflow.
Email integrations.
Sending queue.

PHASE 6 — AUTOMATION

Reply handling.
Autopilot.
Fresh-copy regeneration.
Scheduled discovery.
Daily digests.

PHASE 7 — TESTING

Unit tests.
Integration tests.
End-to-end tests.
Security checks.
Responsive testing.
Sending safeguards.
22. IMPORTANT DEVELOPMENT INSTRUCTIONS

Do not just generate a static dashboard.

Build a real, functional application.

Do not leave buttons without working actions.

Do not use fake data as if it were real data.

Use mock providers only when credentials are unavailable, and clearly label demo mode.

Do not pretend that discovery, enrichment, verification, sending, or replies have succeeded when they have not.

Use clean architecture and modular services.

Create reusable UI components.

Handle errors and loading states properly.

Make the system extensible for future integrations.

Do not put the entire application in one component.

Do not stop after creating the landing page.

After each implementation phase:

Run the application.
Check for errors.
Run relevant tests.
Fix broken functionality.
Update the project documentation.

If something is ambiguous, make a sensible engineering decision and document it rather than blocking progress unnecessarily.

23. FINAL EXPECTED RESULT

Deliver a complete, production-oriented AI lead generation platform with:

Premium Explee-inspired marketing website.
Modern SaaS dashboard.
Multi-company management.
Company profiles.
Natural-language lead briefs.
AI-powered discovery.
Buying signal analysis.
Decision-maker enrichment.
Email verification.
Personalised email generation.
Draft-first campaign management.
Gmail, Microsoft 365 and SMTP integrations.
Unified reply inbox.
AI reply suggestions.
Scheduled Autopilot.
Fresh-copy regeneration.
Daily digests.
Analytics.
Local-first deployment.
Secure, extensible architecture.

Start by inspecting the repository and the three reference projects. Then implement the product systematically. Prioritise a beautiful, usable interface and real end-to-end functionality over superficial feature counts.