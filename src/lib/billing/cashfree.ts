import "server-only";
import { createHmac, timingSafeEqual } from "node:crypto";
import { env } from "@/lib/core/env";

const base = () => (env.CASHFREE_ENV === "production" ? "https://api.cashfree.com/pg" : "https://sandbox.cashfree.com/pg");
const headers = () => ({
  "x-client-id": env.CASHFREE_APP_ID ?? "",
  "x-client-secret": env.CASHFREE_SECRET_KEY ?? "",
  "x-api-version": "2023-08-01",
  "content-type": "application/json",
});

export type CfOrder = { order_id: string; order_status: string; order_amount: number; payment_session_id?: string };

export async function createOrder(o: { orderId: string; amountPaise: number; customerId: string; email: string; phone: string }): Promise<CfOrder> {
  const res = await fetch(`${base()}/orders`, {
    method: "POST", headers: headers(), signal: AbortSignal.timeout(15_000),
    body: JSON.stringify({
      order_id: o.orderId,
      order_amount: Number((o.amountPaise / 100).toFixed(2)),
      order_currency: "INR",
      customer_details: { customer_id: o.customerId, customer_email: o.email, customer_phone: o.phone },
      order_meta: { return_url: `${env.APP_URL}/app/billing?order_id={order_id}`, notify_url: `${env.APP_URL}/api/cashfree/webhook` },
      order_note: "LeadGod prepaid balance",
    }),
  });
  if (!res.ok) throw new Error(`Payment gateway refused the order (${res.status}).`);
  return (await res.json()) as CfOrder;
}

/** The only source of truth for whether money arrived: ask Cashfree directly, never trust a browser or a webhook body. */
export async function fetchOrder(orderId: string): Promise<CfOrder | null> {
  const res = await fetch(`${base()}/orders/${encodeURIComponent(orderId)}`, { headers: headers(), signal: AbortSignal.timeout(15_000) });
  return res.ok ? ((await res.json()) as CfOrder) : null;
}

/** Cashfree signs timestamp + raw body with the secret key (HMAC-SHA256, base64). */
export function verifyWebhook(rawBody: string, timestamp: string | null, signature: string | null): boolean {
  if (!timestamp || !signature || !env.CASHFREE_SECRET_KEY) return false;
  const t = Number(timestamp);
  const ms = t < 1e12 ? t * 1000 : t; // Cashfree sends epoch milliseconds; accept seconds too
  if (!Number.isFinite(ms) || Math.abs(Date.now() - ms) > 10 * 60_000) return false;
  const expected = createHmac("sha256", env.CASHFREE_SECRET_KEY).update(timestamp + rawBody).digest("base64");
  const a = Buffer.from(signature), b = Buffer.from(expected);
  return a.length === b.length && timingSafeEqual(a, b);
}
