# LeadGod

AI lead generation and sales automation: company profile, lead briefs, discovery, buying signals, decision-makers, email verification, personalised sequences, draft-first campaigns, reply inbox, Autopilot, digests and analytics.

Nothing is sent until you click **Create and Start Campaign**.

> **Hosting note:** the full app needs a Node host, a SQLite file and a background worker, so it cannot run on Cloudflare Pages. The static marketing site and docs are on Cloudflare Pages (https://leadsgod.pages.dev). The app runs on an Oracle Cloud VM at https://leadsgod.online (see [docs/DEPLOY-ORACLE.md](docs/DEPLOY-ORACLE.md)). You can also run it locally or with Docker (see Quick start).

## The agent pipeline (URL first, no questions)

Enter a website in the bar at the top of the site. Nothing else is asked, and **no account is needed**: you get a guest workspace and all seven steps run. You only create an account (your guest work is kept) when you want to send email. Seven steps run on their own, and each reports where its data came from:

1. **Research your company**: reads your homepage and key pages (public only, SSRF-guarded) and extracts the description, keywords, location (from structured data, an address on the site, or the country domain), contact details and profiles.
2. **Explore competitors**: competitors named on your site; AI suggestions (labeled, verify them) with an OpenAI key. Paid Exa searches are never run without approval.
3. **Define campaigns**: customer segments from your offer and keywords (AI, or labeled templates without a key). Each segment becomes a lead brief and a campaign.
4. **Find potential customers**: every segment is searched in **OpenStreetMap** (every local business) and **Wikidata** (larger institutions with official websites). Each website is read live for buying signals, four at a time.
5. **Find decision makers**: up to two named people per company from their own pages, with verified emails.
6. **Write emails**: a 3-step draft sequence per prospect, one campaign per segment. Drafts only.
7. **Book demos**: your booking link (optional) becomes the call-to-action.

`/start?site=...` previews steps 1 to 3; `POST /api/start` creates the guest workspace and starts the full run (rate limited per address, public URLs only). Anything that can send (starting a campaign, connecting a mailbox, sending, approving a reply, enabling Autopilot, approving paid searches) requires a real account; `startCampaign` also refuses guest workspaces itself. It fills only empty profile fields and never overwrites your edits. When it cannot tell where you sell or whom you sell to, it stops and says so; the **Adjust and re-run** panel lets you give a place or a target business type.

Without keys: no competitor suggestions, template-based segments and email copy (badged "Template (no AI key)"). Large commercial B2B databases are not included; set `EXA_API_KEY` for web-scale discovery with cost approval.

## Quick start

```
npm install
copy .env.example .env     # set ENCRYPTION_KEY and SESSION_SECRET (32-byte hex)
npm run setup              # create/migrate the SQLite database
npm run dev                # http://localhost:3000
npm run worker             # separate terminal: sending, reply sync, schedules
```

Docker: `docker compose up --build` (web + worker share a volume).

## Real vs. demo

| Module | With no keys | With keys |
|---|---|---|
| Discovery | OpenStreetMap (real, public) or a labeled **Demo** provider | Exa (paid, asks for approval first) |
| Signals | Real checks of public websites | same |
| People | Real names only if published on the company's own pages | AI-assisted extraction |
| Email status | MX check + patterns | ZeroBounce / Reoon |
| Copy | "Template (no AI key)" | OpenAI-compatible model |
| Sending | **Dry-run** mailbox (messages stored as `simulated`) | Gmail, Microsoft 365, SMTP |

Demo leads and simulated sends are labeled in the UI and excluded from analytics.

## Email status

- **VERIFIED**: syntax and MX ok, and confirmed by a provider or published on the company's own site. The only sendable status by default.
- **RISKY**: role address or provider doubt. Opt-in per campaign.
- **GUESS**: pattern-generated, unconfirmed. Never sent.
- **INVALID**: bad syntax, disposable domain or no mail server. Never sent.

Suppressed and unsubscribed addresses are blocked at review time and again at send time.

## Safety

Human approval by default; one-click HMAC-signed unsubscribe plus List-Unsubscribe header; AES-256-GCM for stored credentials; SSRF-guarded fetching; per-workspace isolation; sensitive or ambiguous replies are escalated, never auto-answered.

## Checks

`npm run typecheck`, `npm test` (76 tests, no network), `npm run build`.
`npx tsx --env-file=.env scripts/live-check.ts "dental clinic" "Austin, Texas"` runs a real OSM and website check.

## Not verified here

Gmail/Microsoft OAuth, SMTP/IMAP sending and sync, Exa and AI-model modes were not exercised (no credentials).

## Deviations from the original brief

SQLite + Drizzle instead of Postgres + Prisma; a DB-backed job queue + worker instead of Redis/Inngest. No code from the AGPL reference projects was used. The marketing visuals are code-built (SVG/CSS); the Higgsfield connector available here is read-only.
