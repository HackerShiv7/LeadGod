"use client";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { signIn, signUp, type FormState } from "./actions";

export function AuthForm({ mode, google = false }: { mode: "sign-in" | "sign-up"; google?: boolean }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "sign-in" ? signIn : signUp, undefined);
  const params = useSearchParams();
  const site = params.get("site") ?? "";
  const claim = params.get("claim") === "1" && mode === "sign-up";
  const pay = params.get("pay") === "1";
  const urlErr = params.get("err");
  return (
    <div className="space-y-4">
    {google && (
      <>
        <a href={pay ? "/api/auth/google/start?pay=1" : "/api/auth/google/start"} className="flex h-11 w-full items-center justify-center gap-3 rounded-lg border border-line bg-raised text-sm font-medium transition hover:border-accent active:scale-[.98]">
          <svg viewBox="0 0 24 24" className="h-5 w-5" aria-hidden><path fill="#4285F4" d="M23.5 12.3c0-.8-.1-1.5-.2-2.3H12v4.5h6.5a5.6 5.6 0 0 1-2.4 3.7v3h3.9c2.3-2.1 3.5-5.2 3.5-8.9z"/><path fill="#34A853" d="M12 24c3.2 0 6-1.1 7.9-2.9l-3.9-3c-1.1.7-2.4 1.2-4 1.2-3.1 0-5.7-2.1-6.6-4.9H1.4v3.1A12 12 0 0 0 12 24z"/><path fill="#FBBC05" d="M5.4 14.3a7.2 7.2 0 0 1 0-4.6V6.6H1.4a12 12 0 0 0 0 10.8l4-3.1z"/><path fill="#EA4335" d="M12 4.8c1.8 0 3.3.6 4.6 1.8l3.4-3.4A12 12 0 0 0 1.4 6.6l4 3.1C6.3 6.9 8.9 4.8 12 4.8z"/></svg>
          Continue with Google
        </a>
        <div className="flex items-center gap-3 text-xs text-muted"><span className="h-px flex-1 bg-line" />or<span className="h-px flex-1 bg-line" /></div>
      </>
    )}
    {urlErr && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{urlErr}</p>}
    <form action={action} className="space-y-4" noValidate>
      {pay && <input type="hidden" name="pay" value="1" />}
      {mode === "sign-up" && (
        <>
          <Field label="Your name"><Input name="name" autoComplete="name" required /></Field>
          {!claim && <Field label="Your website" hint="Optional. We'll create your first company profile from it."><Input name="site" defaultValue={site} inputMode="url" placeholder="yourcompany.com" /></Field>}
        </>
      )}
      <Field label="Work email"><Input name="email" type="email" autoComplete="email" required /></Field>
      <Field label="Password" hint={mode === "sign-up" ? "At least 8 characters." : undefined}><Input name="password" type="password" autoComplete={mode === "sign-in" ? "current-password" : "new-password"} required minLength={mode === "sign-up" ? 8 : undefined} /></Field>
      {state?.error && <p role="alert" className="rounded-lg border border-bad/30 bg-bad/10 px-3 py-2 text-sm text-bad">{state.error}</p>}
      <Button className="w-full" size="lg" disabled={pending}>{pending && <Loader2 className="h-4 w-4 animate-spin" />}{mode === "sign-in" ? "Sign in" : "Create account"}</Button>
    </form>
    </div>
  );
}
