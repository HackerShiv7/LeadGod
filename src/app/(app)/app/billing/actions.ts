"use server";
import { randomBytes } from "node:crypto";
import { db, schema } from "@/lib/db";
import { run, num } from "@/lib/app/action-utils";
import { requireAccount } from "@/lib/auth/session";
import { createOrder } from "@/lib/billing/cashfree";
import { createOrder as createRzp } from "@/lib/billing/razorpay";
import { features } from "@/lib/core/env";
import { rateLimit } from "@/lib/auth/rate-limit";

const MIN = 2000, MAX = 50_000; // rupees

export async function startTopup(fd: FormData) {
  return run("/app/billing", async ({ ws, session }) => {
    requireAccount(session);
    if (!features.billing()) throw new Error("Online payments are not switched on for this server yet.");
    const rupees = Math.floor(num(fd, "amount", 0));
    if (rupees < MIN) throw new Error(`The minimum payment is ₹${MIN.toLocaleString("en-IN")}. Please enter ₹${MIN.toLocaleString("en-IN")} or more.`);
    if (rupees > MAX) throw new Error(`You can add up to ₹${MAX.toLocaleString("en-IN")} at a time.`);
    const phone = String(fd.get("phone") ?? "").replace(/\D/g, "").slice(-10);
    const razor = features.razorpay(); // Razorpay first; Cashfree only when Razorpay is not set up
    if (!razor && !/^[6-9]\d{9}$/.test(phone)) throw new Error("Enter your 10-digit mobile number. The payment gateway requires it.");
    if (!rateLimit(`topup:${ws}`, 10, 60 * 60_000)) throw new Error("Too many payment attempts. Try again later.");
    const orderId = `LG_${Date.now().toString(36)}_${randomBytes(5).toString("hex")}`;
    if (razor) {
      const rz = await createRzp({ receipt: orderId, amountPaise: rupees * 100, notes: { order_id: orderId, workspace: ws } });
      await db.insert(schema.paymentOrders).values({ id: orderId, workspaceId: ws, userId: session.user.id, amountPaise: rupees * 100, gateway: "razorpay", paymentSessionId: rz.id });
      return { msg: "Opening secure checkout…", to: `/app/billing?pay=${orderId}` };
    }
    const cf = await createOrder({ orderId, amountPaise: rupees * 100, customerId: session.user.id.replace(/[^A-Za-z0-9_-]/g, "").slice(0, 40), email: session.user.email, phone });
    if (!cf.payment_session_id) throw new Error("The payment gateway did not return a checkout session.");
    await db.insert(schema.paymentOrders).values({ id: orderId, workspaceId: ws, userId: session.user.id, amountPaise: rupees * 100, paymentSessionId: cf.payment_session_id });
    return { msg: "Opening secure checkout…", to: `/app/billing?pay=${orderId}` };
  });
}
