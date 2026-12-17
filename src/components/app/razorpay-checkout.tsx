"use client";
import { reloadForCheckout } from "@/lib/billing/needs-reload";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

declare global { interface Window { Razorpay?: new (o: Record<string, unknown>) => { open: () => void; on: (e: string, f: () => void) => void } } }

/** Loads Razorpay's checkout and opens it for one order. UPI, card and net banking details are typed on Razorpay's window, never on ours. */
export function RazorpayCheckout({ keyId, orderId, amountPaise, email, phone, callbackUrl, back }: { keyId: string; orderId: string; amountPaise: number; email: string; phone: string; callbackUrl: string; back: string }) {
  const [err, setErr] = useState("");
  useEffect(() => {
    if (reloadForCheckout()) return;
    const go = () => {
      try {
        const rz = new window.Razorpay!({ key: keyId, amount: amountPaise, currency: "INR", order_id: orderId, name: "LeadGod", description: "Prepaid balance", prefill: { email, contact: phone }, theme: { color: "#7c6cf0" }, callback_url: callbackUrl, redirect: true, modal: { ondismiss: () => { window.location.href = back; } } });
        rz.on("payment.failed", () => setErr("The payment did not go through. You were not charged. Try again."));
        rz.open();
      } catch { setErr("Could not open the payment window. Reload and try again."); }
    };
    if (window.Razorpay) return go();
    const s = document.createElement("script");
    s.src = "https://checkout.razorpay.com/v1/checkout.js";
    s.onload = go;
    s.onerror = () => setErr("Could not load the payment window. Check your connection and try again.");
    document.head.appendChild(s);
  }, [keyId, orderId, amountPaise, email, phone, callbackUrl, back]);
  return err ? <p className="text-sm text-bad">{err}</p> : <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Opening secure checkout…</p>;
}
