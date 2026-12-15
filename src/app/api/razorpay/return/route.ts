import { NextResponse } from "next/server";
import { verifyCheckout } from "@/lib/billing/razorpay";
import { settleOrder } from "@/lib/billing/settle";
import { db, schema } from "@/lib/db";
import { eq } from "drizzle-orm";
import { env } from "@/lib/core/env";

/** Razorpay's checkout sends the buyer back here (a POST). The signature is checked, then the payment is confirmed with Razorpay before crediting. The buyer then lands on the Balance page. */
export async function POST(req: Request) {
  const back = (q: string) => NextResponse.redirect(`${env.APP_URL}/app/billing${q}`, 303);
  try {
    const f = await req.formData();
    const rzpOrder = String(f.get("razorpay_order_id") ?? ""), pay = String(f.get("razorpay_payment_id") ?? ""), sig = String(f.get("razorpay_signature") ?? "");
    if (!verifyCheckout(rzpOrder, pay, sig)) return back("?err=" + encodeURIComponent("We could not verify that payment. If money was taken it will be credited once Razorpay confirms it."));
    const [o] = await db.select({ id: schema.paymentOrders.id }).from(schema.paymentOrders).where(eq(schema.paymentOrders.paymentSessionId, rzpOrder));
    if (!o) return back("");
    await settleOrder(o.id).catch(() => {});
    return back(`?order_id=${o.id}`);
  } catch { return back(""); }
}
