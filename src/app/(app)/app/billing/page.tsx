import { and, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { RazorpayCheckout } from "@/components/app/razorpay-checkout";
import { CashfreeCheckout } from "@/components/app/cashfree-checkout";
import { Lock } from "lucide-react";
import Link from "next/link";
import { balance, billingOn, priceOf, rupees, recentTransactions } from "@/lib/billing/wallet";
import { settleOrder } from "@/lib/billing/settle";
import { env, features } from "@/lib/core/env";
import { startTopup } from "./actions";

export default async function Billing({ searchParams }: { searchParams: Promise<Flashable & { pay?: string; order_id?: string }> }) {
  const { ws, session } = await appContext();
  const q = await searchParams;
  const on = billingOn();
  let note: { ok?: string; err?: string } = {};
  if (on && q.order_id && /^[A-Za-z0-9_-]{6,60}$/.test(q.order_id)) {
    const r = await settleOrder(q.order_id, ws);
    note = r === "paid" ? { ok: "Payment received. Your balance is updated." } : r === "failed" ? { err: "That payment did not go through. You were not charged." } : r === "pending" ? { ok: "Payment is still being confirmed. Refresh in a minute." } : {};
  }
  let checkout: string | null = null;
  let rzp: { orderId: string; amountPaise: number } | null = null;
  if (on && q.pay && /^[A-Za-z0-9_-]{6,60}$/.test(q.pay)) {
    const [o] = await db.select().from(schema.paymentOrders).where(and(eq(schema.paymentOrders.id, q.pay), eq(schema.paymentOrders.workspaceId, ws), eq(schema.paymentOrders.status, "created")));
    if (o?.gateway === "razorpay") rzp = { orderId: o.paymentSessionId as string, amountPaise: o.amountPaise };
    else checkout = o?.paymentSessionId ?? null;
  }
  const [bal, txs] = await Promise.all([balance(ws), recentTransactions(ws)]);
  const guest = session.user.isGuest;
  return (
    <>
      <PageHeader title="Balance" description="Prepaid money for sending email and WhatsApp messages. You only pay for what you send." />
      <Flash ok={note.ok ?? q.ok} err={note.err ?? q.err} />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card className="lg:col-span-1">
          <CardHeader title="Current balance" />
          <div className="p-5">
            <p className="text-4xl font-semibold tabular-nums">{rupees(bal)}</p>
            <p className="mt-3 text-sm text-muted">Email: {rupees(priceOf("email"))} each · WhatsApp: {rupees(priceOf("whatsapp"))} each. Rehearsal (dry-run) sends are free.</p>
            {!on && <p className="mt-3 text-xs text-muted">Payments are not connected on this server, so nothing is being charged.</p>}
          </div>
        </Card>
        <Card className="lg:col-span-2">
          <CardHeader title="Add money" description={`Pay by UPI, card or net banking on ${features.razorpay() ? "Razorpay" : "Cashfree"}'s secure page.`} />
          <div className="p-5">
            {rzp && env.RAZORPAY_KEY_ID ? <RazorpayCheckout keyId={env.RAZORPAY_KEY_ID} orderId={rzp.orderId} amountPaise={rzp.amountPaise} email={session.user.email} phone="" callbackUrl={`${env.APP_URL}/api/razorpay/return`} back="/app/billing" /> : checkout ? <CashfreeCheckout sessionId={checkout} mode={env.CASHFREE_ENV} /> : guest ? (
              <div className="flex items-center gap-3 text-sm text-muted"><Lock className="h-4 w-4" /> Sign up to add money. <Link className="text-accent underline" href="/sign-up?claim=1&pay=1">Create your account</Link></div>
            ) : (
              <form action={startTopup} className="grid gap-4 md:grid-cols-3">
                <Field label="Amount (₹)" hint="₹2,000 is just a test amount and finishes fast. We suggest ₹5,000, ₹10,000 or above. Maximum ₹50,000."><Input name="amount" type="number" min={2000} max={50000} step={1} defaultValue={2000} required /></Field>
                <Field label="Your mobile number" hint={features.razorpay() ? "Optional" : "Required by the payment gateway"}><Input name="phone" inputMode="numeric" placeholder="98765 43210" required={!features.razorpay()} /></Field>
                <div className="flex items-end"><Submit disabled={!on}>Add money</Submit></div>
                <p className="text-xs text-muted md:col-span-3">Refunds are reviewed by our team. <a className="underline" href="/payment-terms" target="_blank">Refund policy</a></p>
              </form>
            )}
          </div>
        </Card>
      </div>
      <Card className="mt-6">
        <CardHeader title="History" />
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead className="text-left text-muted"><tr><th className="p-3">When</th><th className="p-3">What</th><th className="p-3 text-right">Amount</th><th className="p-3 text-right">Balance</th></tr></thead>
            <tbody>
              {txs.length === 0 && <tr><td className="p-3 text-muted" colSpan={4}>No transactions yet.</td></tr>}
              {txs.map((t) => (
                <tr key={t.id} className="border-t border-line">
                  <td className="p-3 whitespace-nowrap">{t.createdAt.toLocaleString("en-IN")}</td>
                  <td className="p-3">{t.note || t.kind}</td>
                  <td className={`p-3 text-right tabular-nums ${t.amountPaise < 0 ? "text-bad" : "text-ok"}`}>{t.amountPaise < 0 ? "−" : "+"}{rupees(Math.abs(t.amountPaise))}</td>
                  <td className="p-3 text-right tabular-nums">{rupees(t.balanceAfterPaise)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </Card>
    </>
  );
}
