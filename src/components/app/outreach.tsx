"use client";
import Link from "next/link";
import { useActionState, useEffect, useRef, useState } from "react";
import { payAndJoin, type FormState } from "@/app/(auth)/actions";
import { Field, Input } from "@/components/ui/form";
import { Check, Loader2, Lock, Mail, MessageCircle, Send, Wallet as WalletIcon, X } from "lucide-react";
import { cn } from "@/lib/utils";

export type Draft = { id: string; name: string; sub: string; to: string; subject?: string; body: string; href?: string; locked?: boolean };
/** `wallet`: null when the person can send; otherwise where "add money" leads. */
export type Wallet = { href: string; guest: boolean } | null;

const initials = (s: string) => s.split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("");

function Dialog({ wide, open, onClose, label, children }: { wide?: boolean; open: boolean; onClose: () => void; label: string; children: React.ReactNode }) {
  const ref = useRef<HTMLDialogElement>(null);
  useEffect(() => { const d = ref.current; if (!d) return; if (open && !d.open) d.showModal(); else if (!open && d.open) d.close(); }, [open]);
  return (
    <dialog ref={ref} onClose={onClose} aria-label={label} className={cn(wide ? "w-[min(820px,calc(100vw-24px))]" : "w-[min(640px,calc(100vw-24px))]", "m-auto rounded-2xl border border-line bg-surface p-0 text-fg shadow-2xl backdrop:bg-black/60 backdrop:backdrop-blur-sm")}>
      {open && <div className="max-h-[88vh] overflow-y-auto p-5"><button type="button" onClick={onClose} aria-label="Close" className="float-right rounded-lg p-2 text-muted hover:bg-raised"><X className="h-4 w-4" /></button>{children}</div>}
    </dialog>
  );
}

function PayForm({ guest }: { guest: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(payAndJoin, undefined);
  // React clears a form after its action runs, so what was typed is kept in state.
  const [v, setV] = useState({ email: "", password: "", amount: "2000", phone: "" });
  const bind = (k: keyof typeof v) => ({ name: k, value: v[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => setV({ ...v, [k]: e.target.value }) });
  return (
    <form action={action} className="space-y-3">
      <p className="text-sm font-semibold">{guest ? "Create your account and add money" : "Add money to your wallet"}</p>
      <div className="rounded-xl border-2 border-accent bg-accent/10 p-4 shadow-[0_0_0_4px_rgba(124,92,255,0.12)]">
        <label htmlFor="pay-amount" className="text-sm font-semibold">Amount to add</label>
        <div className="mt-2 flex items-center gap-2 rounded-lg border border-accent/60 bg-surface px-3 focus-within:ring-2 focus-within:ring-accent">
          <span className="text-2xl font-semibold text-accent">₹</span>
          <input id="pay-amount" {...bind("amount")} type="number" min={2000} max={50000} step={1} required inputMode="numeric" className="w-full bg-transparent py-2 text-3xl font-bold tabular-nums outline-none" />
        </div>
        <div className="mt-3 flex flex-wrap gap-2" role="group" aria-label="Quick amounts">
          {[2000, 5000, 10000, 20000].map((n) => <button key={n} type="button" onClick={() => setV({ ...v, amount: String(n) })} aria-pressed={v.amount === String(n)} className={cn("rounded-full border px-3 py-1 text-xs font-medium", v.amount === String(n) ? "border-accent bg-accent text-white" : "border-line text-muted hover:border-accent")}>₹{n.toLocaleString("en-IN")}{n === 5000 && " · suggested"}</button>)}
        </div>
        {Number(v.amount) < 5000 && <p role="status" className="mt-3 rounded-lg bg-surface px-3 py-2 text-sm"><b>₹2,000 is just a test amount</b> and finishes fast. We suggest recharging with <button type="button" className="font-semibold text-accent underline" onClick={() => setV({ ...v, amount: "5000" })}>₹5,000</button>, <button type="button" className="font-semibold text-accent underline" onClick={() => setV({ ...v, amount: "10000" })}>₹10,000</button> or above, so your messages keep going.</p>}
        <p className="mt-2 text-xs text-muted">Minimum ₹2,000, maximum ₹50,000. You only pay for the messages you send.</p>
      </div>
      {guest && <>
        <Field label="Email"><Input {...bind("email")} type="email" autoComplete="email" placeholder="you@company.com" required /></Field>
        <Field label="Password" hint="At least 8 characters. Already registered? Use your password."><Input {...bind("password")} type="password" autoComplete="new-password" minLength={8} required /></Field>
      </>}
      <Field label="Mobile number" hint="Optional"><Input {...bind("phone")} inputMode="numeric" autoComplete="tel" placeholder="98765 43210" /></Field>
      {state?.error && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
      <p className="text-xs text-muted">Refunds are reviewed by our team under the refund policy. By paying you accept the <a className="underline" href="/terms" target="_blank">Terms</a>, <a className="underline" href="/payment-terms" target="_blank">Payment Terms</a> and <a className="underline" href="/privacy" target="_blank">Privacy Policy</a>.</p>
      <button type="submit" disabled={pending} className="inline-flex w-full items-center justify-center gap-2 rounded-lg bg-accent px-4 py-3 text-sm font-semibold text-white hover:opacity-90 disabled:opacity-60">{pending ? <Loader2 className="h-4 w-4 animate-spin" /> : <WalletIcon className="h-4 w-4" />}{guest ? "Create account and pay" : "Pay now"}</button>
      <p className="flex items-center justify-center gap-1.5 text-center text-xs text-muted"><Lock className="h-3.5 w-3.5 shrink-0" />Card, UPI and net banking are entered on the payment gateway&apos;s secure page</p>
      {guest && <p className="text-center text-xs text-muted"><a className="text-accent underline" href="/api/auth/google/start?pay=1">Use Google instead</a></p>}
    </form>
  );
}

function WalletPrompt({ wallet, open, onClose }: { wallet: Wallet; open: boolean; onClose: () => void }) {
  return (
    <Dialog wide open={open} onClose={onClose} label="Add money to send">
      <div className="grid gap-6 md:grid-cols-2">
        <div>
          <h2 className="inline-block rounded-md bg-accent/15 px-2 py-1 text-2xl font-bold uppercase text-accent">Start sending</h2>
          <ul className="mt-4 space-y-3 text-sm">
            {["Finds businesses that match what you sell", "Drafts email and WhatsApp messages for them", "You approve before anything is sent", "Pay only for messages that are actually sent", "Keep finding and contacting clients every day, as far as your balance and safe sending limits allow"].map((t) => (
              <li key={t} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 shrink-0 text-ok" />{t}</li>
            ))}
          </ul>
        </div>
        <div className="md:border-l md:border-line md:pl-6">
          <PayForm guest={!!wallet?.guest} />
        </div>
      </div>
    </Dialog>
  );
}

function Message({ d, channel, wallet, onBlocked }: { d: Draft; channel: "email" | "whatsapp"; wallet: Wallet; onBlocked: () => void }) {
  const email = channel === "email";
  const label = email ? "Send email" : "Send WhatsApp";
  const btn = cn("inline-flex items-center gap-2 rounded-lg px-4 py-2.5 text-sm font-semibold text-white hover:opacity-90", email ? "bg-accent" : "bg-ok");
  return (
    <div className="min-w-0 rounded-xl border border-line bg-raised/30">
      <div className="border-b border-line px-4 py-3 text-sm"><span className="mr-3 text-muted">To</span>{d.to}</div>
      {email && <div className="border-b border-line px-4 py-3 text-sm"><span className="mr-3 text-muted">Subj</span><strong>{d.subject}</strong></div>}
      <div className="max-h-[420px] overflow-y-auto whitespace-pre-wrap break-words px-4 py-4 text-sm leading-relaxed">{d.body}</div>
      <div className="border-t border-line p-3">
        {wallet || !d.href ? <button type="button" onClick={onBlocked} className={btn}><Send className="h-4 w-4" />{label}</button> : <Link href={d.href} className={btn}><Send className="h-4 w-4" />Review and send</Link>}
      </div>
    </div>
  );
}

/** List of prospects on the left, the draft for the chosen one on the right. */
export function Outreach({ items, channel, wallet }: { items: Draft[]; channel: "email" | "whatsapp"; wallet: Wallet }) {
  const [sel, setSel] = useState(0);
  const [ask, setAsk] = useState(false);
  const d = items.find((x, i) => i === sel && !x.locked) ?? items.find((x) => !x.locked);
  if (!d) return <p className="p-4 text-sm text-muted">No drafts yet.</p>;
  return (
    <div className="grid gap-4 p-4 md:grid-cols-[260px_1fr]">
      <ul className="max-h-[540px] space-y-2 overflow-y-auto">
        {items.map((x, i) => (
          <li key={x.id}>
            <button type="button" onClick={() => (x.locked ? setAsk(true) : setSel(i))} aria-pressed={x.id === d.id} className={cn("flex w-full items-center gap-3 rounded-xl border p-3 text-left text-sm transition", x.id === d.id ? "border-accent bg-raised" : "border-line hover:bg-raised/60")}>
              <span aria-hidden className="grid h-9 w-9 shrink-0 place-items-center rounded-lg bg-accent/15 text-xs font-semibold text-accent">{x.locked ? <Lock className="h-4 w-4" /> : initials(x.name)}</span>
              <span className="min-w-0"><span className="block truncate font-medium">{x.name}</span><span className="block truncate text-xs text-muted">{x.sub}</span></span>
            </button>
          </li>
        ))}
      </ul>
      <Message d={d} channel={channel} wallet={wallet} onBlocked={() => setAsk(true)} />
      <WalletPrompt wallet={wallet} open={ask} onClose={() => setAsk(false)} />
    </div>
  );
}

/** Shown once when a demo scan finishes: the first email and WhatsApp draft, ready to look at. */
export function DraftPopup({ runId, email, whatsapp, wallet }: { runId: string; email?: Draft; whatsapp?: Draft; wallet: Wallet }) {
  const [open, setOpen] = useState(false);
  const [ask, setAsk] = useState(false);
  const [tab, setTab] = useState<"email" | "whatsapp">(email ? "email" : "whatsapp");
  useEffect(() => {
    const key = `draft-popup:${runId}`;
    try { if (sessionStorage.getItem(key)) return; sessionStorage.setItem(key, "1"); } catch { /* private mode: just show it */ }
    setOpen(true);
  }, [runId]);
  const d = tab === "email" ? email : whatsapp;
  return (
    <>
      <Dialog open={open && !ask} onClose={() => setOpen(false)} label="Your drafts are ready">
        <h2 className="text-xl font-semibold">Your messages are drafted</h2>
        <p className="mt-1 text-sm text-muted">Written for your first prospect. Read it, then send when you are ready.</p>
        <div className="my-3 flex gap-2">
          {([["email", "Email", Mail, email], ["whatsapp", "WhatsApp", MessageCircle, whatsapp]] as const).map(([k, l, I, has]) => has && (
            <button key={k} type="button" onClick={() => setTab(k)} aria-pressed={tab === k} className={cn("inline-flex items-center gap-2 rounded-lg px-3 py-2 text-sm", tab === k ? "bg-raised font-medium" : "text-muted")}><I className="h-4 w-4" />{l}</button>
          ))}
        </div>
        {d && <Message d={d} channel={tab} wallet={wallet} onBlocked={() => setAsk(true)} />}
      </Dialog>
      <WalletPrompt wallet={wallet} open={ask} onClose={() => { setAsk(false); setOpen(false); }} />
    </>
  );
}

/** The country search as a demo visitor sees it: visible, locked, and opening the one-step payment popup. */
export function LockedCountrySearch() {
  const [ask, setAsk] = useState(false);
  return (
    <div className="mt-4">
      <p className="mb-1 text-sm text-muted">Search for customers in</p>
      <button type="button" onClick={() => setAsk(true)} className="inline-flex h-10 w-64 max-w-full items-center gap-2 rounded-lg border border-line bg-raised px-3 text-sm hover:border-accent" aria-label="Country search, locked">
        <Lock className="h-4 w-4 text-muted" />Choose a country
      </button>
      <WalletPrompt wallet={{ href: "/sign-up?claim=1&pay=1", guest: true }} open={ask} onClose={() => setAsk(false)} />
    </div>
  );
}
