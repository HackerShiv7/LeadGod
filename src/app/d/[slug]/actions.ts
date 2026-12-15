"use server";
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { rateLimit } from "@/lib/auth/rate-limit";

const EMAIL = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

/** Public form: anyone can ask for a demo. Limited per address, with a hidden trap field for bots. Nothing is emailed from here. */
export async function requestDemo(fd: FormData) {
  const slug = String(fd.get("slug") ?? "");
  const h = await headers();
  const ip = (h.get("x-forwarded-for") ?? "").split(",")[0].trim() || "unknown";
  const go = (k: "sent" | "err", m = "") => redirect(`/d/${slug}?${k}=${encodeURIComponent(m || "1")}`);
  if (String(fd.get("website") ?? "")) go("sent"); // bots fill the hidden field; pretend it worked
  if (!rateLimit(`demoreq:${ip}`, 5, 60 * 60_000)) go("err", "Too many requests. Please try again later.");
  const name = String(fd.get("name") ?? "").trim().slice(0, 80);
  const email = String(fd.get("email") ?? "").trim().toLowerCase().slice(0, 120);
  const phone = String(fd.get("phone") ?? "").replace(/[^\d+()\-\s]/g, "").slice(0, 24);
  const message = String(fd.get("message") ?? "").trim().slice(0, 600);
  if (!name || !EMAIL.test(email)) go("err", "Please enter your name and a valid email.");
  const [page] = await db.select().from(schema.demoPages).where(eq(schema.demoPages.slug, slug));
  if (!page || !page.enabled) go("err", "This page is not available.");
  await db.insert(schema.demoRequests).values({ workspaceId: page!.workspaceId, demoPageId: page!.id, name, email, phone, message });
  go("sent");
}
