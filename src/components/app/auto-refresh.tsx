"use client";
import { useEffect } from "react";
import { useRouter } from "next/navigation";

/** Re-fetches server data every few seconds while background work is running. */
export function AutoRefresh({ ms = 4000 }: { ms?: number }) {
  const router = useRouter();
  useEffect(() => { const t = setInterval(() => router.refresh(), ms); return () => clearInterval(t); }, [router, ms]);
  return <div className="mb-4 flex items-center gap-2 text-xs text-muted" role="status"><span className="h-2 w-2 animate-pulseDot rounded-full bg-accent" />Working in the background. This page updates automatically.</div>;
}
