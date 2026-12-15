"use server";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { headers } from "next/headers";
import { eq } from "drizzle-orm";
import { z } from "zod";
import { db, schema } from "@/lib/db";
import { hashPassword, verifyPassword } from "@/lib/auth/password";
import { createSession, destroySession, getSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { domainOf, normalizeUrl } from "@/lib/utils";
import { audit } from "@/lib/core/log";
import { setActiveCompany } from "@/lib/app/context";
import { runAgentPipeline, startRun } from "@/lib/research/agents";

export type FormState = { error?: string } | undefined;

const ip = async () => (await headers()).get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";

const signUpSchema = z.object({
  name: z.string().trim().min(1, "Enter your name").max(80),
  email: z.string().trim().toLowerCase().email("Enter a valid email address"),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  site: z.string().trim().max(200).optional(),
});

export async function signUp(_: FormState, fd: FormData): Promise<FormState> {
  if (!rateLimit(`signup:${await ip()}`, 10, 15 * 60_000)) return { error: "Too many attempts. Try again in a few minutes." };
  const parsed = signUpSchema.safeParse(Object.fromEntries(fd));
  if (!parsed.success) return { error: parsed.error.issues[0].message };
  const { name, email, password, site } = parsed.data;
  const [exists] = await db.select({ id: schema.users.id }).from(schema.users).where(eq(schema.users.email, email));
  if (exists) return { error: "An account with this email already exists. Sign in instead." };

  // Claiming: a guest who signs up keeps the workspace they already built. The same user row is upgraded in place.
  const current = await getSession();
  if (current?.user.isGuest) {
    await db.update(schema.users).set({ name, email, passwordHash: await hashPassword(password), isGuest: false }).where(eq(schema.users.id, current.user.id));
    await db.update(schema.workspaces).set({ name: `${name.split(" ")[0]}'s workspace` }).where(eq(schema.workspaces.id, current.workspace.id));
    await db.update(schema.autopilotSettings).set({ enabled: true, dailyLeadLimit: 100 }).where(eq(schema.autopilotSettings.workspaceId, current.workspace.id)); // Autopilot is on for every signed-up user; they set the time
    await audit(current.workspace.id, { type: "user", id: current.user.id }, "account.claimed", { type: "workspace", id: current.workspace.id });
    redirect("/app/campaigns");
  }

  const [user] = await db.insert(schema.users).values({ name, email, passwordHash: await hashPassword(password) }).returning();
  const [workspace] = await db.insert(schema.workspaces).values({ name: `${name.split(" ")[0]}'s workspace` }).returning();
  await db.insert(schema.memberships).values({ userId: user.id, workspaceId: workspace.id, role: "owner" });
  await audit(workspace.id, { type: "user", id: user.id }, "workspace.created", { type: "workspace", id: workspace.id });

  let companyId: string | null = null;
  if (site) {
    const website = normalizeUrl(site);
    const domain = domainOf(website);
    if (domain) {
      const [c] = await db.insert(schema.companies).values({ workspaceId: workspace.id, name: domain, website }).returning();
      await db.insert(schema.companyProfiles).values({ workspaceId: workspace.id, companyId: c.id });
      await db.insert(schema.autopilotSettings).values({ workspaceId: workspace.id, companyId: c.id, enabled: true, dailyLeadLimit: 100 });
      companyId = c.id;
    }
  }
  await createSession(user.id, workspace.id);
  if (companyId) {
    await setActiveCompany(companyId);
    // Explee-style: the URL is all we need. Start every step now, with no questions.
    const run = await startRun(workspace.id, companyId, { location: "", bookingUrl: "", auto: true });
    after(() => runAgentPipeline(run.id).catch(() => {}));
  }
  redirect(companyId ? "/app/pipeline" : "/app");
}

export async function signIn(_: FormState, fd: FormData): Promise<FormState> {
  const email = String(fd.get("email") ?? "").trim().toLowerCase();
  const password = String(fd.get("password") ?? "");
  if (!rateLimit(`signin:${await ip()}:${email}`, 8, 15 * 60_000)) return { error: "Too many attempts. Try again in a few minutes." };
  const [user] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  // Same message for unknown email and wrong password.
  if (!user || !(await verifyPassword(password, user.passwordHash))) return { error: "Email or password is incorrect." };
  const [m] = await db.select().from(schema.memberships).where(eq(schema.memberships.userId, user.id)).limit(1);
  if (!m) return { error: "This account has no workspace." };
  await createSession(user.id, m.workspaceId);
  redirect("/app");
}

export async function signOut() {
  await destroySession();
  redirect("/");
}
