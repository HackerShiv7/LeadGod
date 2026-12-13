import { db, schema } from "@/lib/db";
import { randomToken } from "@/lib/core/crypto";
import { domainOf, normalizeUrl } from "@/lib/utils";
import { assertPublicUrl } from "@/lib/core/safe-fetch";

/**
 * A guest is a real user row flagged `isGuest`, with an unguessable placeholder address and a password
 * hash that can never match. Everything in the product works for them except actions that can send email,
 * which call `requireAccount`. Claiming the account (sign-up while a guest) upgrades the same row in place,
 * so nothing they built is lost.
 */
export async function createGuestWorkspace(siteInput: string, brief = "") {
  // No website: the visitor's own short description stands in for it (nothing is fetched).
  const noSite = !siteInput.trim() && brief.trim().length >= 20;
  const website = noSite ? "" : normalizeUrl(siteInput);
  const domain = noSite ? brief.trim().replace(/\s+/g, " ").slice(0, 40) : domainOf(website);
  if (!domain) throw new Error("Enter a website like yourcompany.com, or describe your business in a sentence or two.");
  if (website) await assertPublicUrl(website); // same SSRF guard as every other fetch

  const [user] = await db.insert(schema.users).values({
    email: `guest-${randomToken(9).toLowerCase()}@guest.invalid`, name: "Guest", passwordHash: "!", isGuest: true,
  }).returning();
  const [workspace] = await db.insert(schema.workspaces).values({ name: `${domain} (guest)` }).returning();
  await db.insert(schema.memberships).values({ userId: user.id, workspaceId: workspace.id, role: "owner" });
  const [company] = await db.insert(schema.companies).values({ workspaceId: workspace.id, name: domain, website }).returning();
  await db.insert(schema.companyProfiles).values({ workspaceId: workspace.id, companyId: company.id, ...(noSite ? { description: brief.trim().slice(0, 1500), productsServices: brief.trim().slice(0, 400) } : {}) });
  await db.insert(schema.autopilotSettings).values({ workspaceId: workspace.id, companyId: company.id });
  return { user, workspace, company, domain };
}
