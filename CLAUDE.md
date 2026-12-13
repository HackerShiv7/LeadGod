# CLAUDE.md: LeadGod handoff

This project was started in a Claude chat session and handed to Claude Code. Read this file first, then `docs/SPEC.md` (the full product brief) and `docs/PLAN.md` (research findings and engineering decisions).

## What this is

LeadGod (name configurable via `PRODUCT_NAME`) is a local-first, AI-powered lead generation and sales automation platform. Pipeline: company profile → lead briefs → discovery (OpenStreetMap / Exa) → buying signals → decision-maker enrichment → email verification → personalised sequences → draft-first campaigns with explicit human approval → sending (Gmail / Microsoft 365 / SMTP) → reply inbox with classification → Autopilot → digests → analytics.

## Hard rules (from the spec, do not relax)

- **No code from `ethanplusai/sellbird` or `cmn-labs/autogtm`.** Both are AGPL-3.0. Reuse ideas only and write everything from scratch. No Explee branding, copy or assets either.
- Human approval is the default before any outbound email. A campaign starts only when the user clicks **"Create and Start Campaign"**.
- Only `VERIFIED` addresses are sendable (`RISKY` only if a campaign explicitly opts in). Never send to `INVALID`, suppressed or unsubscribed addresses.
- Never fabricate leads, people, signals, emails or metrics. When keys are missing, use demo providers and **label them "Demo"** in the UI and the DB (`isDemo`, `generatedBy: "demo"`, message status `simulated`). Analytics count only real stored events and exclude `simulated` messages.
- AI must never reply on its own to ambiguous, sensitive, legal or high-risk messages. Unsubscribe replies suppress immediately.
- Secrets (API keys, mailbox credentials) stay on the server, encrypted with AES-256-GCM (`src/lib/core/crypto.ts`).
- Every business query filters by `workspaceId` (tenant isolation).
- Wrap third-party text (websites, replies) in `untrusted()` before sending it to a model.

## Stack and decisions

- Next.js 15 App Router, React 19, TypeScript (strict), Tailwind 3, hand-built shadcn-style UI in `src/components/ui`, lucide-react, Recharts.
- **Drizzle ORM + libSQL (SQLite file at `data/leadpilot.db`)** instead of Prisma/Postgres. Reason: zero-service local setup on Windows, and Prisma engines could not be downloaded in the original build sandbox. You may switch to Prisma/Postgres on this machine if you prefer, but update `docs/PLAN.md`.
- DB-backed job queue (`src/lib/jobs/queue.ts`: idempotency keys, atomic claim, exponential-backoff retries) + `npm run worker` (`scripts/worker.ts`) instead of Redis/Inngest.
- Database sessions: hashed token in an httpOnly cookie (`src/lib/auth/session.ts`).
- AI: `src/lib/ai/provider.ts`, an OpenAI-compatible chat completions endpoint with JSON-schema structured output validated by zod 4. Every caller needs a deterministic demo fallback.

## Progress

All 15 build phases are implemented: migrations, design system, marketing site, auth and app shell (17 modules), discovery (OSM/Exa/demo), signals, enrichment, verification, copywriting, campaigns, sending, replies, autopilot, digests, analytics, tests, Docker, README.

Verified: typecheck clean, 60/60 tests, production build, live OSM + website check, browser walkthrough (sign-up, profile, demo discovery, draft campaign, dry-run send, simulated reply classification), mobile (375px) overflow check on the marketing site and app pages.

Not verified (no credentials): Gmail/Microsoft OAuth, SMTP/IMAP, Exa, AI-model mode, worker run in production, light mode visuals.

Agent pipeline (Explee-style, URL first, fully automatic; 7 steps persisted in `agent_runs`): `src/lib/research/{site,strategy,agents}.ts`, sources OpenStreetMap + Wikidata (`discovery/wikidata.ts`), public preview at `/start`, in-app page `/app/pipeline`, top-of-page URL bar `components/marketing/url-bar.tsx`. Guests: `/api/start` makes a guest user (`users.isGuest`, `lib/auth/guest.ts`); sending paths call `requireAccount` and sign-up while a guest upgrades the same user in place. Product name is LeadGod.

Notes: `scripts/seed.ts` was dropped on purpose (no fake data); use demo discovery in the UI. `scripts/live-check.ts` is a manual tool.

## Commands

```
npm install
cp .env.example .env   # fill keys you have; leave others blank for demo mode
npm run setup          # migrate
npm run dev            # http://localhost:3000
npm run worker         # background jobs and schedules
npm test && npm run typecheck && npm run build
```
