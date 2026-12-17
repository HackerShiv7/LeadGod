"use client";
import { reloadForCheckout } from "@/lib/billing/needs-reload";
import { useEffect, useState } from "react";
import { Loader2 } from "lucide-react";

declare global { interface Window { Cashfree?: (o: { mode: "sandbox" | "production" }) => { checkout: (o: { paymentSessionId: string; redirectTarget?: string }) => Promise<unknown> } } }

/** Loads Cashfree's checkout script and opens it for one payment session. Card and UPI details are typed on Cashfree's page, never on ours. */
export function CashfreeCheckout({ sessionId, mode }: { sessionId: string; mode: "sandbox" | "production" }) {
  const [err, setErr] = useState("");
  useEffect(() => {
    if (reloadForCheckout()) return;
    const go = () => {
      try { void window.Cashfree!({ mode }).checkout({ paymentSessionId: sessionId, redirectTarget: "_self" }); }
      catch { setErr("Could not open the payment page. Reload and try again."); }
    };
    if (window.Cashfree) return go();
    const s = document.createElement("script");
    s.src = "https://sdk.cashfree.com/js/v3/cashfree.js";
    s.onload = go;
    s.onerror = () => setErr("Could not load the payment page. Check your connection and try again.");
    document.head.appendChild(s);
  }, [sessionId, mode]);
  return err ? <p className="text-sm text-bad">{err}</p> : <p className="flex items-center gap-2 text-sm text-muted"><Loader2 className="h-4 w-4 animate-spin" /> Opening secure checkout…</p>;
}
