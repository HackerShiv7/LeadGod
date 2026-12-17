import Link from "next/link";
import { Suspense } from "react";
import { AuthForm } from "../auth-form";
import { Logo } from "@/components/marketing/nav";
import { features } from "@/lib/core/env";

export const dynamic = "force-dynamic";
export const metadata = { title: "Create your workspace" };

export default async function Page({ searchParams }: { searchParams: Promise<{ claim?: string; pay?: string }> }) {
  const q = await searchParams;
  const claim = q.claim === "1";
  return (
    <div className="grid min-h-screen lg:grid-cols-[1fr_1.1fr]">
      <div className="flex flex-col justify-center px-6 py-12 sm:px-14">
        <div className="mx-auto w-full max-w-sm">
          <Logo />
          <h1 className="mt-10 text-3xl font-semibold tracking-tight">{claim ? "Create an account to send" : "Create your workspace"}</h1>
          <p className="mt-2 text-ink-3">{claim ? "Everything you have built so far is kept. Research, leads and drafts need no account; sending does." : "Free and local-first. Set up in a minute."}</p>
          <div className="mt-8"><Suspense><AuthForm mode="sign-up" google={features.gmail()} /></Suspense></div>
          <p className="mt-6 text-sm text-ink-3"><>Have an account? <Link className="text-accent hover:underline" href={q.pay === "1" ? "/sign-in?pay=1" : "/sign-in"}>Sign in</Link></></p>
        </div>
      </div>
      <aside className="relative hidden overflow-hidden bg-ink p-14 text-paper lg:flex lg:flex-col lg:justify-end">
        <div aria-hidden className="absolute -right-24 -top-24 h-[420px] w-[420px] rounded-full bg-[radial-gradient(closest-side,rgba(139,123,255,.5),transparent)]" />
        <p className="relative max-w-md font-serif text-4xl italic leading-tight">&ldquo;Nothing leaves the building until you say so.&rdquo;</p>
        <p className="relative mt-4 text-sm text-paper/60">Human approval is the default for every outbound email.</p>
      </aside>
    </div>
  );
}
