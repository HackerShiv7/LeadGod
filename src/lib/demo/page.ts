import "server-only";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/core/env";

const RESERVED = new Set(["www", "app", "api", "admin", "mail", "smtp", "ftp", "static", "assets", "cdn", "login", "sign-in", "sign-up", "terms", "contact", "billing", "demo", "d", "u", "start"]);

export const slugify = (s: string) => s.toLowerCase().normalize("NFKD").replace(/[̀-ͯ]/g, "").replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 40);
export const validSlug = (s: string) => /^[a-z0-9](?:[a-z0-9-]{0,38}[a-z0-9])?$/.test(s) && !RESERVED.has(s);

export async function freeSlug(base: string): Promise<string> {
  let slug = slugify(base) || "demo";
  if (!validSlug(slug)) slug = `${slug}-demo`;
  for (let i = 0; i < 6; i++) {
    const candidate = i === 0 ? slug : `${slug.slice(0, 34)}-${Math.random().toString(36).slice(2, 6)}`;
    const [hit] = await db.select({ id: schema.demoPages.id }).from(schema.demoPages).where(eq(schema.demoPages.slug, candidate));
    if (!hit && validSlug(candidate)) return candidate;
  }
  throw new Error("Could not find a free demo address. Try again.");
}

/** Subdomain links need a wildcard DNS record, so they stay off until DEMO_SUBDOMAINS=on. Path links work everywhere. */
export function demoUrl(slug: string): string {
  if (env.DEMO_SUBDOMAINS === "on" && env.DEMO_BASE_DOMAIN) return `https://${slug}.${env.DEMO_BASE_DOMAIN}`;
  return `${env.APP_URL}/d/${slug}`;
}

const pieces = (t: string) => t.split(/\n|;|•|•|(?<=[.!?])\s+/).map((x) => x.replace(/^[-*\s]+/, "").trim()).filter((x) => x.length > 8 && x.length < 160);

/** Page copy comes only from what the owner wrote in their profile. Nothing is invented; an empty profile is refused by the caller. */
export function contentFromProfile(company: { name: string }, p: { description: string; productsServices: string; uniqueSellingPropositions: string; painPoints: string }) {
  const what = pieces(p.productsServices)[0] ?? pieces(p.description)[0] ?? "";
  const bullets = [...pieces(p.uniqueSellingPropositions), ...pieces(p.painPoints).map((x) => `We help with: ${x.replace(/\.$/, "")}`)].slice(0, 6);
  return { headline: what ? `${company.name}: ${what.replace(/\.$/, "")}` : company.name, summary: p.description.slice(0, 600), bullets, hasContent: Boolean(what || bullets.length) };
}
