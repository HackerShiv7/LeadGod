import { localPath } from "@/lib/core/input-guard";
import "server-only";
import { redirect } from "next/navigation";
import { appContext } from "./context";

/** Redirect back with a flash message in the query string (no personal data goes in it). */
export function back(path: string, kind: "ok" | "err", msg: string): never {
  const u = new URL(path, "http://x");
  u.searchParams.set(kind, msg.slice(0, 240));
  redirect(`${u.pathname}${u.search}`);
}

/** Run an action body; convert thrown errors to a flash message. Framework redirects pass through. */
export async function run(path: string, fn: (ctx: Awaited<ReturnType<typeof appContext>>) => Promise<{ msg: string; to?: string } | void>): Promise<void> {
  const ctx = await appContext();
  path = localPath(path);
  let result: { msg: string; to?: string } | void;
  try {
    result = await fn(ctx);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e && String((e as { digest: unknown }).digest).startsWith("NEXT_REDIRECT")) throw e;
    back(path, "err", (e as Error).message || "Something went wrong");
  }
  if (result) back(result.to ?? path, "ok", result.msg);
  redirect(path);
}

export const str = (fd: FormData, k: string) => String(fd.get(k) ?? "").trim();
export const num = (fd: FormData, k: string, d: number) => { const n = Number(fd.get(k)); return Number.isFinite(n) && fd.get(k) !== null && fd.get(k) !== "" ? n : d; };
export const list = (fd: FormData, k: string) => str(fd, k).split(/[\n,;]/).map((x) => x.trim()).filter(Boolean);
