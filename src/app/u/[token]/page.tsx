import { readUnsubToken } from "@/lib/sending/gate";
import { suppress } from "@/lib/campaigns/service";
import { rateLimit } from "@/lib/auth/rate-limit";

export const dynamic = "force-dynamic";
export const metadata = { title: "Unsubscribe", robots: { index: false } };

/** One-click unsubscribe. The signed token proves the link came from us; the address is suppressed immediately. */
export default async function Unsubscribe({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const t = readUnsubToken(token);
  let ok = false;
  if (t && rateLimit(`unsub:${t.e}`, 20, 3600_000)) { await suppress(t.w, t.e, "unsubscribe", "link"); ok = true; }
  return (
    <main className="marketing-body grid min-h-screen place-items-center px-6">
      <div className="max-w-md text-center">
        <h1 className="text-3xl font-semibold tracking-tight">{ok ? "You're unsubscribed" : "This link isn't valid"}</h1>
        <p className="mt-3 text-ink-3">{ok ? `${t!.e} will not receive any more emails from us.` : "The unsubscribe link is invalid or has expired. Reply to the email with “unsubscribe” and we'll remove you."}</p>
      </div>
    </main>
  );
}
