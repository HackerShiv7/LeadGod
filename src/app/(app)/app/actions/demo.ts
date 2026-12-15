"use server";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { run, str } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";
import { contentFromProfile, demoUrl, freeSlug } from "@/lib/demo/page";
import { domainOf } from "@/lib/utils";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** One click: builds the public demo page from the profile, sets it as the booking link, and fills in the owner's contact. */
export async function createDemoLink(fd: FormData) {
  const back = str(fd, "back") || "/app/profile";
  return run(back, async ({ ws, company, session }) => {
    requireAccount(session);
    if (!company) throw new Error("Add a company first.");
    const [p] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, company.id));
    const [existing] = await db.select().from(schema.demoPages).where(and(eq(schema.demoPages.companyId, company.id), eq(schema.demoPages.workspaceId, ws)));
    if (existing) {
      await db.update(schema.companyProfiles).set({ bookingUrl: demoUrl(existing.slug) }).where(eq(schema.companyProfiles.companyId, company.id));
      return { msg: "Your demo link is already live and set as your booking link." };
    }
    const c = contentFromProfile(company, p);
    if (!c.hasContent) throw new Error("Describe what you sell in your profile first (products and services), then create the link.");
    const slug = await freeSlug(domainOf(company.website ?? "") ? (domainOf(company.website ?? "") as string).split(".")[0] : company.name);
    await db.insert(schema.demoPages).values({
      workspaceId: ws, companyId: company.id, slug, headline: c.headline, summary: c.summary, bullets: c.bullets,
      contactName: p.senderName || session.user.name, contactEmail: session.user.email,
    });
    await db.update(schema.companyProfiles).set({ bookingUrl: demoUrl(slug) }).where(eq(schema.companyProfiles.companyId, company.id));
    await audit(ws, { type: "user", id: session.user.id }, "demo.created", { type: "company", id: company.id }, { slug });
    return { msg: `Demo link created: ${demoUrl(slug)}` };
  });
}

export async function saveDemoPage(fd: FormData) {
  return run("/app/profile", async ({ ws, session }) => {
    requireAccount(session);
    const headline = str(fd, "headline").slice(0, 140);
    if (!headline) throw new Error("The page needs a headline.");
    const email = str(fd, "contactEmail").slice(0, 120);
    if (email && !EMAIL.test(email)) throw new Error("Enter a valid contact email.");
    const phone = str(fd, "contactPhone").replace(/[^\d+()\-\s]/g, "").slice(0, 24);
    await db.update(schema.demoPages).set({
      headline, summary: str(fd, "summary").slice(0, 800), bullets: str(fd, "bullets").split("\n").map((x) => x.trim()).filter(Boolean).slice(0, 8).map((x) => x.slice(0, 160)),
      contactName: str(fd, "contactName").slice(0, 80), contactEmail: email, contactPhone: phone, enabled: str(fd, "enabled") === "on",
    }).where(and(eq(schema.demoPages.id, str(fd, "id")), eq(schema.demoPages.workspaceId, ws)));
    return { msg: "Demo page saved." };
  });
}
