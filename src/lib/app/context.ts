import "server-only";
import { cookies } from "next/headers";
import { and, eq, asc } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { requireSession } from "@/lib/auth/session";

const COMPANY_COOKIE = "lp_company";

/** Session + the active company (cookie, validated against the workspace). */
export async function appContext() {
  const session = await requireSession();
  const companies = await db
    .select()
    .from(schema.companies)
    .where(eq(schema.companies.workspaceId, session.workspace.id))
    .orderBy(asc(schema.companies.createdAt));
  const wanted = (await cookies()).get(COMPANY_COOKIE)?.value;
  const company = companies.find((c) => c.id === wanted) ?? companies[0] ?? null;
  return { session, ws: session.workspace.id, companies, company };
}

/** For pages that cannot work without a company. */
export async function companyContext() {
  const ctx = await appContext();
  return { ...ctx, company: ctx.company };
}

export async function setActiveCompany(id: string) {
  (await cookies()).set(COMPANY_COOKIE, id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 60 * 60 * 24 * 365 });
}

export async function getOwnedCompany(ws: string, id: string) {
  const [c] = await db.select().from(schema.companies).where(and(eq(schema.companies.id, id), eq(schema.companies.workspaceId, ws)));
  return c ?? null;
}
