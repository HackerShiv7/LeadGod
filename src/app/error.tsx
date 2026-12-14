"use client";
import { useEffect } from "react";

/** Last-resort page for an error inside any route: a short message and a retry, never a stack trace. */
export default function ErrorPage({ error, reset }: { error: Error & { digest?: string }; reset: () => void }) {
  useEffect(() => { console.error(error); }, [error]);
  return (
    <div style={{ minHeight: "60vh", display: "grid", placeItems: "center", padding: 24, textAlign: "center", fontFamily: "system-ui, sans-serif" }}>
      <div>
        <h1 style={{ fontSize: 22, fontWeight: 600, marginBottom: 8 }}>This page hit a snag</h1>
        <p style={{ opacity: 0.7, marginBottom: 16 }}>It is not your fault. Your work is saved. Try again, and if it keeps happening come back in a minute.</p>
        <button onClick={() => reset()} style={{ padding: "8px 18px", borderRadius: 8, border: "1px solid currentColor", cursor: "pointer", background: "transparent", color: "inherit" }}>Try again</button>
      </div>
    </div>
  );
}
