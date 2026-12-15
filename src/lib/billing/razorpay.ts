import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/core/env";

const auth = () => `Basic ${Buffer.from(`${env.RAZORPAY_KEY_ID ?? ""}:${env.RAZORPAY_KEY_SECRET ?? ""}`).toString("base64")}`;
const hdr = () => ({ authorization: auth(), "content-type": "application/json" });

export type RzpOrder = { id: string; status: string; amount: number; amount_paid: number; currency: string; receipt?: string };

/** Creates a Razorpay order. `receipt` is our own order id. Amounts are in paise. */
export async function createOrder(o: { receipt: string; amountPaise: number; notes: Record<string, string> }): Promise<RzpOrder> {
  const res = await fetch("https://api.razorpay.com/v1/orders", {
    method: "POST", headers: hdr(), signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({ amount: o.amountPaise, currency: "INR", receipt: o.receipt, notes: o.notes }),
  });
  if (!res.ok) throw new Error(`Payment gateway refused the order (${res.status}).`);
  return (await res.json()) as RzpOrder;
}

/** The only source of truth for whether money arrived: ask Razorpay directly, never trust a browser or a webhook body. */
export async function fetchOrder(rzpOrderId: string): Promise<RzpOrder | null> {
  const res = await fetch(`https://api.razorpay.com/v1/orders/${encodeURIComponent(rzpOrderId)}`, { headers: hdr(), signal: AbortSignal.timeout(15_000) });
  return res.ok ? ((await res.json()) as RzpOrder) : null;
}

const same = (a: string, b: string) => { const x = Buffer.from(a), y = Buffer.from(b); return x.length === y.length && timingSafeEqual(x, y); };

/** Checkout returns order_id|payment_id signed with the key secret (HMAC-SHA256, hex). */
export function verifyCheckout(orderId: string, paymentId: string, signature: string): boolean {
  if (!env.RAZORPAY_KEY_SECRET || !orderId || !paymentId || !signature) return false;
  return same(createHmac("sha256", env.RAZORPAY_KEY_SECRET).update(`${orderId}|${paymentId}`).digest("hex"), signature);
}

/** Webhooks are signed with the webhook secret you set in the Razorpay dashboard (HMAC-SHA256 of the raw body, hex). */
export function verifyWebhook(rawBody: string, signature: string | null): boolean {
  if (!signature || !env.RAZORPAY_WEBHOOK_SECRET) return false;
  return same(createHmac("sha256", env.RAZORPAY_WEBHOOK_SECRET).update(rawBody).digest("hex"), signature);
}
