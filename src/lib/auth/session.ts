import "server-only";
import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { and, eq, gt } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { randomToken, sha256 } from "@/lib/core/crypto";
import { env } from "@/lib/core/env";

const COOKIE = "lp_session";
const TTL_MS = 30 * 24 * 3600 * 1000;
const GUEST_TTL_MS = 7 * 24 * 3600 * 1000;

export type Session = {
  sessionId: string;
  user: { id: string; email: string; name: string; isGuest: boolean };
  workspace: { id: string; name: string; productName: string };
  role: "owner" | "admin" | "member";
};

export async function createSession(userId: string, workspaceId: string, opts: { guest?: boolean } = {}) {
  const ttl = opts.guest ? GUEST_TTL_MS : TTL_MS;
  const token = randomToken();
  await db.insert(schema.sessions).values({
    tokenHash: sha256(token),
    userId,
    workspaceId,
    expiresAt: new Date(Date.now() + ttl),
  });
  const jar = await cookies();
  jar.set(COOKIE, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: env.APP_URL.startsWith("https://"),
    path: "/",
    maxAge: ttl / 1000,
  });
}

export async function destroySession() {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (token) await db.delete(schema.sessions).where(eq(schema.sessions.tokenHash, sha256(token)));
  jar.delete(COOKIE);
}

export async function getSession(): Promise<Session | null> {
  const jar = await cookies();
  const token = jar.get(COOKIE)?.value;
  if (!token) return null;
  const rows = await db
    .select({
      sessionId: schema.sessions.id,
      user: { id: schema.users.id, email: schema.users.email, name: schema.users.name, isGuest: schema.users.isGuest },
      workspace: {
        id: schema.workspaces.id,
        name: schema.workspaces.name,
        productName: schema.workspaces.productName,
      },
      role: schema.memberships.role,
    })
    .from(schema.sessions)
    .innerJoin(schema.users, eq(schema.users.id, schema.sessions.userId))
    .innerJoin(schema.workspaces, eq(schema.workspaces.id, schema.sessions.workspaceId))
    .innerJoin(
      schema.memberships,
      and(eq(schema.memberships.userId, schema.users.id), eq(schema.memberships.workspaceId, schema.workspaces.id)),
    )
    .where(and(eq(schema.sessions.tokenHash, sha256(token)), gt(schema.sessions.expiresAt, new Date())))
    .limit(1);
  return rows[0] ?? null;
}

/** Use at the top of every app page and server action. */
export async function requireSession(): Promise<Session> {
  const s = await getSession();
  if (!s) redirect("/sign-in");
  return s;
}

/** Guests may research and draft, but anything that can send email needs a real account. */
export function requireAccount(s: Session): void {
  if (s.user.isGuest) redirect("/sign-up?claim=1");
}

export function canAdmin(s: Session) {
  return s.role === "owner" || s.role === "admin";
}
