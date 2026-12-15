import { NextResponse } from "next/server";
import { verifyWebhook } from "@/lib/billing/razorpay";
import { settleOrder } from "@/lib/billing/settle";
import { features } from "@/lib/core/env";

/** Razorpay calls this when a payment is captured. The signature is checked first, then the order is confirmed with Razorpay again before any money is credited. */
export async function POST(req: Request) {
  if (!features.razorpay()) return NextResponse.json({ ok: false }, { status: 404 });
  const raw = await req.text();
  if (raw.length > 200_000 || !verifyWebhook(raw, req.headers.get("x-razorpay-signature"))) return NextResponse.json({ ok: false }, { status: 401 });
  let receipt = "";
  try {
    const j = JSON.parse(raw);
    receipt = String(j?.payload?.order?.entity?.receipt ?? j?.payload?.payment?.entity?.notes?.order_id ?? "");
  } catch { /* ignore */ }
  if (/^[A-Za-z0-9_-]{6,60}$/.test(receipt)) await settleOrder(receipt).catch(() => {});
  return NextResponse.json({ ok: true });
}
