"use client";
import { useActionState } from "react";
import { useSearchParams } from "next/navigation";
import { Loader2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Field, Input } from "@/components/ui/form";
import { signIn, signUp, type FormState } from "./actions";

export function AuthForm({ mode }: { mode: "sign-in" | "sign-up" }) {
  const [state, action, pending] = useActionState<FormState, FormData>(mode === "sign-in" ? signIn : signUp, undefined);
  const params = useSearchParams();
  const site = params.get("site") ?? "";
  const claim = params.get("claim") === "1" && mode === "sign-up";
  return (
    <form action={action} className="space-y-4" noValidate>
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
  );
}
