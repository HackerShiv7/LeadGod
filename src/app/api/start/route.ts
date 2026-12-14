import { NextResponse, after } from "next/server";
import { cookies } from "next/headers";
import { createGuestWorkspace } from "@/lib/auth/guest";
import { createSession } from "@/lib/auth/session";
import { rateLimit } from "@/lib/auth/rate-limit";
import { env } from "@/lib/core/env";
import { runAgentPipeline, startRun } from "@/lib/research/agents";
import { friendlyError } from "@/lib/core/friendly-error";

export const dynamic = "force-dynamic";

/**
 * "Enter your website" with no account. Creates a guest workspace and starts all six steps at once.
 * Plain HTML form POST, so it works before any JavaScript loads.
 */
export async function POST(req: Request) {
  const to = (path: string) => NextResponse.redirect(new URL(path, env.APP_URL), 303);
  const fd = await req.formData().catch(() => null);
  const site = String(fd?.get("site") ?? "").trim().slice(0, 200);
  const brief = String(fd?.get("brief") ?? "").trim().slice(0, 1500);
  const place = String(fd?.get("location") ?? "").trim().slice(0, 80);
  if (!site && brief.length < 20) return to(site || brief ? `/start?err=${encodeURIComponent("Describe your business in at least a sentence.")}` : "/start");
  const ip = req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() ?? "local";
  // Anonymous visitors cause real crawling, so cap them per address and overall.
  if (!rateLimit(`guest:${ip}`, 5, 60 * 60_000) || !rateLimit("guest:all", 120, 60 * 60_000)) {
    return to(`/start?err=${encodeURIComponent("Too many analyses just now. Please try again in a little while.")}`);
  }
  // One automatic second try: a short database lock or a dropped connection should never reach the visitor.
  for (let attempt = 0; attempt < 2; attempt++) try {
    const g = await createGuestWorkspace(site, brief);
    await createSession(g.user.id, g.workspace.id, { guest: true });
    (await cookies()).set("lp_company", g.company.id, { path: "/", httpOnly: true, sameSite: "lax", maxAge: 7 * 24 * 3600 });
    const run = await startRun(g.workspace.id, g.company.id, { location: place, bookingUrl: "", auto: true });
    after(() => runAgentPipeline(run.id).catch(() => {}));
    return to("/app/pipeline");
  } catch (e) {
    console.error("[start] failed", attempt, e);
    if (attempt === 1) return to(`/start?err=${encodeURIComponent(friendlyError(e))}`);
    await new Promise((r) => setTimeout(r, 1500));
  }
  return to(`/start?err=${encodeURIComponent(friendlyError(null))}`);
}
