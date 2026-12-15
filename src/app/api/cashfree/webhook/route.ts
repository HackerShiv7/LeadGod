import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/billing/cashfree";
import { settleOrder } from "@/lib/billing/settle";
import { features } from "@/lib/core/env";

/** Cashfree calls this when a payment changes state. The signature is checked first, then the order is confirmed with Cashfree again before any money is credited. */
export async function POST(req: Request) {
  if (!features.billing()) return NextResponse.json({ ok: false }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 100_000 || !verifyWebhook(raw, req.headers.get("x-webhook-timestamp"), req.headers.get("x-webhook-signature"))) {
    return NextResponse.json({ ok: false }, { status: 401 });
  }
  let orderId = "";
  try { orderId = String(JSON.parse(raw)?.data?.order?.order_id ?? ""); } catch { /* ignore */ }
  if (/^[A-Za-z0-9_-]{6,60}$/.test(orderId)) await settleOrder(orderId).catch(() => {});
  return NextResponse.json({ ok: true });
}
