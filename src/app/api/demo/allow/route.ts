import { NextResponse } from "next/server";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/core/env";
import { validSlug } from "@/lib/demo/page";

/** Caddy asks this before it requests a certificate for <slug>.<base domain>. Only names that really exist get one, so strangers cannot make the server request certificates for random names. */
export async function GET(req: Request) {
  const domain = (new URL(req.url).searchParams.get("domain") ?? "").toLowerCase();
  const base = env.DEMO_BASE_DOMAIN?.toLowerCase();
  if (!base || !domain.endsWith(`.${base}`)) return new NextResponse(null, { status: 404 });
  const slug = domain.slice(0, -(base.length + 1));
  if (!validSlug(slug)) return new NextResponse(null, { status: 404 });
  const [p] = await db.select({ id: schema.demoPages.id }).from(schema.demoPages).where(eq(schema.demoPages.slug, slug));
  return new NextResponse(null, { status: p ? 200 : 404 });
}
