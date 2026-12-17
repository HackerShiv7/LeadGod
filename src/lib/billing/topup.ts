import { randomBytes } from "node:crypto";
import { db, schema } from "@/lib/db";
import { createOrder } from "@/lib/billing/cashfree";
import { createOrder as createRzp } from "@/lib/billing/razorpay";
import { features } from "@/lib/core/env";
import { rateLimit } from "@/lib/auth/rate-limit";

export const MIN_TOPUP = 2000, MAX_TOPUP = 50_000; // rupees
const inr = (n: number) => `₹${n.toLocaleString("en-IN")}`;

/** Why this top-up cannot start, or null. Checked before an account is created, so a bad amount never leaves a half-finished sign-up. */
export function topupProblem(rupees: number, phone: string): string | null {
  if (!features.billing()) return "Online payments are not switched on for this server yet.";
  if (!(rupees >= MIN_TOPUP)) return `The minimum payment is ${inr(MIN_TOPUP)}. Please enter ${inr(MIN_TOPUP)} or more.`;
  if (rupees > MAX_TOPUP) return `You can add up to ${inr(MAX_TOPUP)} at a time.`;
  if (!features.razorpay() && !/^[6-9]\d{9}$/.test(phone)) return "Enter your 10-digit mobile number. The payment gateway requires it.";
  return null;
}

/** Creates the gateway order and returns the page that opens its secure checkout. Razorpay first; Cashfree only when Razorpay is not set up. */
export async function openTopup(o: { ws: string; userId: string; email: string; rupees: number; phone: string }): Promise<string> {
  const problem = topupProblem(o.rupees, o.phone);
  if (problem) throw new Error(problem);
  if (!rateLimit(`topup:${o.ws}`, 10, 60 * 60_000)) throw new Error("Too many payment attempts. Try again later.");
  const orderId = `LG_${Date.now().toString(36)}_${randomBytes(5).toString("hex")}`;
  const row = { id: orderId, workspaceId: o.ws, userId: o.userId, amountPaise: o.rupees * 100 };
  if (features.razorpay()) {
    const rz = await createRzp({ receipt: orderId, amountPaise: row.amountPaise, notes: { order_id: orderId, workspace: o.ws } });
    await db.insert(schema.paymentOrders).values({ ...row, gateway: "razorpay", paymentSessionId: rz.id });
  } else {
    const cf = await createOrder({ orderId, amountPaise: row.amountPaise, customerId: o.userId.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), email: o.email, phone: o.phone });
    if (!cf.payment_session_id) throw new Error("The payment gateway did not return a checkout session.");
    await db.insert(schema.paymentOrders).values({ ...row, paymentSessionId: cf.payment_session_id });
  }
  return `/app/billing?pay=${orderId}`;
}
