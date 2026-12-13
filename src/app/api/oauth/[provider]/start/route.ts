import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { getSession } from "@/lib/auth/session";
import { env, features } from "@/lib/core/env";
import { randomToken, sign } from "@/lib/core/crypto";

export const dynamic = "force-dynamic";

const CFG = {
  google: { url: "https://accounts.google.com/o/oauth2/v2/auth", scope: "openid email https://www.googleapis.com/auth/gmail.send https://www.googleapis.com/auth/gmail.readonly", id: () => env.GOOGLE_CLIENT_ID, on: () => features.gmail(), extra: { access_type: "offline", prompt: "consent" } },
  microsoft: { url: `https://login.microsoftonline.com/${env.MICROSOFT_TENANT}/oauth2/v2.0/authorize`, scope: "offline_access openid email User.Read Mail.Send Mail.Read", id: () => env.MICROSOFT_CLIENT_ID, on: () => features.microsoft(), extra: { prompt: "select_account" } },
} as const;

export async function GET(_: Request, ctx: { params: Promise<{ provider: string }> }) {
  const { provider } = await ctx.params;
  const session = await getSession();
  if (!session) return NextResponse.redirect(`${env.APP_URL}/sign-in`);
  if (session.user.isGuest) return NextResponse.redirect(`${env.APP_URL}/sign-up?claim=1`);
  const cfg = CFG[provider as keyof typeof CFG];
  if (!cfg || !cfg.on()) return NextResponse.redirect(`${env.APP_URL}/app/integrations?err=${encodeURIComponent(`${provider} OAuth isn't configured. Add the client ID and secret to .env.`)}`);
  const state = sign(`${session.workspace.id}:${randomToken(16)}`);
  (await cookies()).set("lp_oauth_state", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: env.APP_URL.startsWith("https://") });
  const q = new URLSearchParams({ client_id: cfg.id()!, redirect_uri: `${env.APP_URL}/api/oauth/${provider}/callback`, response_type: "code", scope: cfg.scope, state, ...cfg.extra });
  return NextResponse.redirect(`${cfg.url}?${q}`);
}
