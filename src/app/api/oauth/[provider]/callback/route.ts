import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth/session";
import { env } from "@/lib/core/env";
import { encryptJson, unsign } from "@/lib/core/crypto";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/core/log";
import type { OAuthCreds } from "@/lib/sending/providers";

export const dynamic = "force-dynamic";
const fail = (m: string) => NextResponse.redirect(`${env.APP_URL}/app/integrations?err=${encodeURIComponent(m)}`);

export async function GET(req: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${env.APP_URL}/sign-in`);
  const url = new URL(req.url);
  const state = url.searchParams.get("state") ?? "";
  const jar = await cookies();
  const expected = jar.get("lp_oauth_state")?.value;
  jar.delete("lp_oauth_state");
  const verified = unsign(state);
  // State must match the cookie and belong to this workspace (CSRF defence).
  if (!expected || expected !== state || !verified || !verified.startsWith(`${session.workspace.id}:`)) return fail("OAuth state check failed. Try connecting again.");
  const code = url.searchParams.get("code");
  if (!code) return fail(url.searchParams.get("error_description") ?? "Authorization was cancelled.");
  const g = provider === "google";
  if (!g && provider !== "microsoft") return fail("Unknown provider.");

  const tokenRes = await fetch(g ? "https://oauth2.googleapis.com/token" : `https://login.microsoftonline.com/${env.MICROSOFT_TENANT}/oauth2/v2.0/token`, {
    method: "POST", headers: { "content-type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ code, grant_type: "authorization_code", client_id: (g ? env.GOOGLE_CLIENT_ID : env.MICROSOFT_CLIENT_ID)!, client_secret: (g ? env.GOOGLE_CLIENT_SECRET : env.MICROSOFT_CLIENT_SECRET)!, redirect_uri: `${env.APP_URL}/api/oauth/${provider}/callback` }),
  });
  if (!tokenRes.ok) return fail(`Token exchange failed (${tokenRes.status}).`);
  const tok = (await tokenRes.json()) as { access_token: string; refresh_token?: string; expires_in: number };
  if (!tok.refresh_token) return fail("No refresh token was returned. Remove the app from your account's connected apps and try again.");
  const me = await fetch(g ? "https://www.googleapis.com/oauth2/v2/userinfo" : "https://graph.microsoft.com/v1.0/me", { headers: { authorization: `Bearer ${tok.access_token}` } });
  const info = (await me.json()) as { email?: string; mail?: string; userPrincipalName?: string; name?: string; displayName?: string };
  const email = (info.email ?? info.mail ?? info.userPrincipalName ?? "").toLowerCase();
  if (!email) return fail("Couldn't read the mailbox address.");
  const creds: OAuthCreds = { kind: "oauth", refreshToken: tok.refresh_token, accessToken: tok.access_token, expiresAt: Date.now() + tok.expires_in * 1000 };
  await db.insert(schema.emailAccounts).values({ workspaceId: session.workspace.id, provider: g ? "gmail" : "microsoft", email, displayName: info.name ?? info.displayName ?? "", credentialsEnc: encryptJson(creds) })
    .onConflictDoUpdate({ target: [schema.emailAccounts.workspaceId, schema.emailAccounts.email], set: { credentialsEnc: encryptJson(creds), status: "active", lastError: null } });
  await audit(session.workspace.id, { type: "user", id: session.user.id }, "mailbox.added", null, { provider, email });
  return NextResponse.redirect(`${env.APP_URL}/app/integrations?ok=${encodeURIComponent(`${email} connected.`)}`);
}
