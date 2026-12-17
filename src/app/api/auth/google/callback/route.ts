import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { env } from "@/lib/core/env";
import { randomToken, unsign } from "@/lib/core/crypto";
import { hashPassword } from "@/lib/auth/password";
import { createSession, getSession } from "@/lib/auth/session";
import { audit } from "@/lib/core/log";

export const dynamic = "force-dynamic";
const back = (m: string) => NextResponse.redirect(`${env.APP_URL}/sign-in?err=${encodeURIComponent(m)}`);

export async function GET(req: Request) {
  const url = new URL(req.url);
  const state = url.searchParams.get("state") ?? "";
  const jar = await cookies();
  const expected = jar.get("lp_google_login")?.value;
  jar.delete("lp_google_login");
  const pay = jar.get("lp_pay")?.value === "1";
  jar.delete("lp_pay");
  if (!expected || expected !== state || !unsign(state)?.startsWith("login:")) return back("Google sign-in check failed. Try again.");
  const code = url.searchParams.get("code");
  if (!code) return back("Google sign-in was cancelled.");

  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, grant_type: "authorization_code", client_id: env.GOOGLE_CLIENT_ID!, client_secret: env.GOOGLE_CLIENT_SECRET!, redirect_uri: `${env.APP_URL}/api/auth/google/callback` }),
  });
  if (!tokenRes.ok) return back(`Google sign-in failed (${tokenRes.status}).`);
  const tok = (await tokenRes.json()) as { access_token: string };
  const me = await fetch("https://www.googleapis.com/oauth2/v3/userinfo", { headers: { authorization: `Bearer ${tok.access_token}` } });
  const info = (await me.json()) as { email?: string; email_verified?: boolean; name?: string };
  const email = (info.email ?? "").toLowerCase();
  // Only a verified Google address proves the person owns it.
  if (!email || info.email_verified !== true) return back("Google did not return a verified email address.");
  const name = (info.name ?? email.split("@")[0]).slice(0, 80);

  const [existing] = await db.select().from(schema.users).where(eq(schema.users.email, email));
  if (existing) {
    const [m] = await db.select().from(schema.memberships).where(eq(schema.memberships.userId, existing.id)).limit(1);
    if (!m) return back("This account has no workspace.");
    // Email sign-up does not prove who owns an address, Google does. Drop any earlier password and sessions, so someone who registered this address first cannot stay in.
    await db.update(schema.users).set({ passwordHash: await hashPassword(randomToken(24)) }).where(eq(schema.users.id, existing.id));
    await db.delete(schema.sessions).where(eq(schema.sessions.userId, existing.id));
    await createSession(existing.id, m.workspaceId);
    return NextResponse.redirect(`${env.APP_URL}${pay ? "/app/billing" : "/app"}`);
  }

  // A guest who continues with Google keeps what they built: the same user row is upgraded in place.
  const current = await getSession();
  if (current?.user.isGuest) {
    await db.update(schema.users).set({ name, email, passwordHash: await hashPassword(randomToken(24)), isGuest: false }).where(eq(schema.users.id, current.user.id));
    await db.update(schema.workspaces).set({ name: `${name.split(" ")[0]}'s workspace` }).where(eq(schema.workspaces.id, current.workspace.id));
    await db.update(schema.autopilotSettings).set({ enabled: true, dailyLeadLimit: 100 }).where(eq(schema.autopilotSettings.workspaceId, current.workspace.id)); // same as signing up with email
    await audit(current.workspace.id, { type: "user", id: current.user.id }, "account.claimed", { type: "workspace", id: current.workspace.id }, { via: "google" });
    return NextResponse.redirect(`${env.APP_URL}${pay ? "/app/billing" : "/app/pipeline"}`);
  }

  const [user] = await db.insert(schema.users).values({ name, email, passwordHash: await hashPassword(randomToken(24)) }).returning();
  const [workspace] = await db.insert(schema.workspaces).values({ name: `${name.split(" ")[0]}'s workspace` }).returning();
  await db.insert(schema.memberships).values({ userId: user.id, workspaceId: workspace.id, role: "owner" });
  await audit(workspace.id, { type: "user", id: user.id }, "workspace.created", { type: "workspace", id: workspace.id }, { via: "google" });
  await createSession(user.id, workspace.id);
  return NextResponse.redirect(`${env.APP_URL}${pay ? "/app/billing" : "/app"}`);
}
