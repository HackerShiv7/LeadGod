import { NextResponse } from "next/server";
import { cookies } from "next/headers";
import { env, features } from "@/lib/core/env";
import { randomToken, sign } from "@/lib/core/crypto";

export const dynamic = "force-dynamic";

/** "Continue with Google": identity only (openid, email, profile). Mailbox access is a separate, explicit step later. */
export async function GET(req: Request) {
  if (!features.gmail()) return NextResponse.redirect(`${env.APP_URL}/sign-in?err=${encodeURIComponent("Google sign-in is not set up on this server yet.")}`);
  const state = sign(`login:${randomToken(16)}`);
  (await cookies()).set("lp_google_login", state, { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: env.APP_URL.startsWith("https://") });
  // Remembered across the trip to Google, so someone who was about to pay still lands on the payment page.
  const jar = await cookies();
  if (new URL(req.url).searchParams.get("pay") === "1") jar.set("lp_pay", "1", { httpOnly: true, sameSite: "lax", path: "/", maxAge: 600, secure: env.APP_URL.startsWith("https://") });
  else jar.delete("lp_pay");
  const q = new URLSearchParams({
    client_id: env.GOOGLE_CLIENT_ID!, redirect_uri: `${env.APP_URL}/api/auth/google/callback`, response_type: "code",
    scope: "openid email profile", state, prompt: "select_account",
  });
  return NextResponse.redirect(`https://accounts.google.com/o/oauth2/v2/auth?${q}`);
}
