"use server";
import { run, num } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { openTopup } from "@/lib/billing/topup";

export async function startTopup(fd: FormData) {
  return run("/app/billing", async ({ ws, session }) => {
    requireAccount(session);
    const phone = String(fd.get("phone") ?? "").replace(/\D/g, "").slice(-10);
    const to = await openTopup({ ws, userId: session.user.id, email: session.user.email, rupees: Math.floor(num(fd, "amount", 0)), phone });
    return { msg: "Opening secure checkout…", to };
  });
}
