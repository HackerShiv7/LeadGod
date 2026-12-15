import "server-only";
import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { audit } from "@/lib/core/log";
import { credit } from "./wallet";
import { fetchOrder } from "./cashfree";
import { fetchOrder as fetchRzp } from "./razorpay";

/** Confirms an order with its gateway (Razorpay or Cashfree) and credits the wallet once. The amount credited is OUR stored amount, never one sent by a browser. */
export async function settleOrder(orderId: string, ws?: string): Promise<"paid" | "pending" | "failed" | "unknown"> {
  const [o] = await db.select().from(schema.paymentOrders).where(ws ? and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.workspaceId, ws)) : eq(schema.paymentOrders.id, orderId));
  if (!o) return "unknown";
  if (o.status === "paid") return "paid";
  if (o.gateway === "razorpay") {
    const rz = o.paymentSessionId ? await fetchRzp(o.paymentSessionId) : null;
    if (!rz) return "pending";
    if (rz.status === "paid" && rz.amount_paid === o.amountPaise && rz.currency === "INR") {
      const [claimed] = await db.update(schema.paymentOrders).set({ status: "paid", paidAt: new Date() }).where(and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.status, "created"))).returning({ id: schema.paymentOrders.id });
      if (claimed) {
        await credit(o.workspaceId, o.amountPaise, "topup", `topup:${orderId}`, "Added via Razorpay");
        await audit(o.workspaceId, { type: "system" }, "wallet.topup", { type: "payment_order", id: orderId }, { amountPaise: o.amountPaise, gateway: "razorpay" });
      }
      return "paid";
    }
    return "pending";
  }
  const cf = await fetchOrder(orderId);
  if (!cf) return "pending";
  if (cf.order_status === "PAID" && Math.round(cf.order_amount * 100) === o.amountPaise) {
    const [claimed] = await db.update(schema.paymentOrders).set({ status: "paid", paidAt: new Date() }).where(and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.status, "created"))).returning();
    if (claimed) {
      await credit(o.workspaceId, o.amountPaise, "topup", `topup:${orderId}`, "Added via Cashfree");
      await audit(o.workspaceId, { type: "system" }, "wallet.topup", { type: "payment_order", id: orderId }, { amountPaise: o.amountPaise });
    }
    return "paid";
  }
  if (["EXPIRED", "TERMINATED", "CANCELLED"].includes(cf.order_status)) {
    await db.update(schema.paymentOrders).set({ status: "failed" }).where(and(eq(schema.paymentOrders.id, orderId), eq(schema.paymentOrders.status, "created")));
    return "failed";
  }
  return "pending";
}
