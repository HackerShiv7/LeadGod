# LeadGod: implementation plan and decisions

## Phase 1 findings

### Reference projects

| Project | License | What we learned (concepts only) |
|---|---|---|
| ethanplusai/sellbird | AGPL-3.0 | Local-first Python app. Free OpenStreetMap (Overpass/Nominatim) discovery, paid sources show cost first. Website-read buying signals with no model calls. Max two decision-makers per company, taken from the company's own pages. Email statuses VERIFIED / RISKY / GUESS / INVALID; only deliverable addresses are sent to. A deterministic pre-send gate (recipient checks, do-not-contact, merge-tag leftovers, link budget, plain text, postal footer). Office-hour send windows per recipient time zone. Replies: auto-replies set aside, opt-outs honoured immediately, risky threads handed to a human. |
| cmn-labs/autogtm | AGPL-3.0 | Next.js + Supabase + Inngest. Multi-company profiles, natural-language Lead Briefs with QUEUE / RUN NOW modes, AI-generated search queries, exploration mode when no briefs are new, AI enrichment (bio, links, audience size, expertise, 1–10 fit score with reasoning), one draft campaign per lead, explicit "Create and Start Campaign", System master switch + Autopilot sweep at 10 AM ET, fresh-copy regeneration, company and global daily digests. |
| explee.com | proprietary | Design principles only: warm off-white canvas, large display headline with a stat line above, URL-input hero CTA, step-by-step product walkthrough built from mock UI panels, single pricing card, FAQ, closing CTA banner, multi-column footer. |

**License decision.** Both repos are AGPL-3.0. Copying their code would make LeadGod AGPL. LeadGod reuses **no code** from either: every module here is written from scratch, and only ideas, workflows and product decisions (which copyright does not cover) were taken. No Explee branding, copy, assets or code is used.

## Engineering decisions

| Decision | Why |
|---|---|
| Next.js 15 (App Router) + React 19 + TypeScript + Tailwind 3 | Matches the brief; one codebase for marketing site, app and API. |
| Hand-built shadcn-style components (`src/components/ui`) | Same patterns as shadcn/ui (cva variants, `cn()`), no CLI step. |
| **Drizzle ORM + libSQL (SQLite file) instead of Prisma + Postgres** | Local-first with zero services: `npm run setup` and it runs, on Windows too. Prisma's engine binaries could not be fetched in the build environment, so it could not be tested. Drizzle is fully typed. libSQL can point to a hosted Turso database for cloud use. A Postgres dialect can be added later behind the same `db` module. |
| DB-backed job queue + `npm run worker` instead of Redis/Inngest | No extra services locally. Jobs have idempotency keys, retries with backoff, row locking and a scheduler (cron-like, time-zone aware). Swappable for Inngest later. |
| Database sessions (hashed tokens in an httpOnly cookie) | Revocable sessions, no third-party auth needed locally. |
| AES-256-GCM for mailbox credentials and provider keys | Secrets never reach the browser; `ENCRYPTION_KEY` lives in `.env`. |
| AI provider interface: OpenAI (structured JSON-schema outputs) or **Demo mode** | Without `OPENAI_API_KEY`, generators use deterministic templates and every result is labeled "Demo". |
| Discovery providers: OpenStreetMap (free, real), Exa (paid, key), Demo (labeled, `.example` domains) | Paid searches carry a cost estimate and need approval before running. |
| Mailbox providers: Gmail OAuth, Microsoft 365 OAuth, SMTP (+IMAP for replies), **Dry-run** | Dry-run records messages as `simulated`, never `sent`; analytics ignore simulated sends. |
| Unsubscribe links are HMAC-signed, no DB lookup token table | One-click unsubscribe adds the address to suppression immediately. |

## Build order

1. Scaffold, design tokens, UI kit, schema, migrations.
2. Marketing site (all sections, SEO metadata, responsive).
3. Auth, workspaces, app shell, company profiles, lead briefs.
4. Pipeline: discovery → signals → enrichment + fit → verification.
5. Outreach: copywriting → campaigns → review/approval → mailboxes → send queue + gate.
6. Automation: reply sync + classification, autopilot, digests, analytics, audit log.
7. Tests (unit: gate, verification, classification, send window, crypto; integration: pipeline on demo providers), typecheck, production build.
