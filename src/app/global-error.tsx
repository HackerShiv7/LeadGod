"use client";

export default function GlobalError({ reset }: { error: Error & { digest?: string }; reset: () => void }) {
  return (
    <html lang="en">
      <body style={{ margin: 0, background: "#0b0d12", color: "#e8eaf0", fontFamily: "system-ui, sans-serif", display: "grid", placeItems: "center", minHeight: "100vh", textAlign: "center" }}>
        <div>
          <h1 style={{ fontSize: 22 }}>LeadGod is taking a breath</h1>
          <p style={{ opacity: 0.7 }}>Something went wrong. Please try again.</p>
          <button onClick={() => reset()} style={{ padding: "8px 18px", borderRadius: 8, cursor: "pointer" }}>Try again</button>
        </div>
      </body>
    </html>
  );
}
