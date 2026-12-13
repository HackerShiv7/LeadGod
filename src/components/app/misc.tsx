import Link from "next/link";
import { Badge, type Tone } from "@/components/ui/card";
import { cn } from "@/lib/utils";

export const EMAIL_TONE: Record<string, Tone> = { VERIFIED: "ok", RISKY: "warn", GUESS: "info", INVALID: "bad", UNKNOWN: "neutral" };
export const EmailStatus = ({ s }: { s: string }) => <Badge tone={EMAIL_TONE[s] ?? "neutral"}>{s.charAt(0) + s.slice(1).toLowerCase()}</Badge>;

const STATUS_TONE: Record<string, Tone> = {
  draft: "neutral", pending_approval: "warn", approved: "info", scheduled: "info", active: "ok", paused: "warn", completed: "accent", failed: "bad",
  queued: "info", running: "accent", idle: "neutral", awaiting_approval: "warn", cancelled: "neutral", pending: "neutral",
  sent: "ok", simulated: "warn", bounced: "bad", blocked: "bad", received: "info", sending: "accent",
  new: "neutral", analyzed: "info", enriched: "accent", qualified: "ok", disqualified: "bad", error: "bad", open: "info", closed: "neutral",
};
export const StatusBadge = ({ s }: { s: string }) => <Badge tone={STATUS_TONE[s] ?? "neutral"}>{s.replace(/_/g, " ")}</Badge>;

export function FitScore({ score }: { score: number | null | undefined }) {
  if (score == null) return <span className="text-xs text-muted">n/a</span>;
  const tone = score >= 8 ? "bg-ok" : score >= 6 ? "bg-warn" : "bg-bad";
  return (
    <span className="inline-flex items-center gap-2" title={`Fit score ${score} of 10`}>
      <span className="h-1.5 w-12 overflow-hidden rounded bg-raised"><span className={cn("block h-full rounded", tone)} style={{ width: `${score * 10}%` }} /></span>
      <span className="tnum text-xs font-medium">{score}</span>
    </span>
  );
}

export function Pagination({ page, pages, base, params = {} }: { page: number; pages: number; base: string; params?: Record<string, string | undefined> }) {
  if (pages <= 1) return null;
  const href = (p: number) => {
    const q = new URLSearchParams(Object.entries(params).filter(([, v]) => v) as [string, string][]);
    q.set("page", String(p));
    return `${base}?${q}`;
  };
  const cls = "rounded-lg border border-line px-3 py-1.5 text-sm hover:bg-raised";
  return (
    <div className="flex items-center justify-between border-t border-line px-4 py-3 text-sm text-muted">
      <span>Page {page} of {pages}</span>
      <div className="flex gap-2">
        {page > 1 ? <Link className={cls} href={href(page - 1)}>Previous</Link> : <span className={cn(cls, "opacity-40")}>Previous</span>}
        {page < pages ? <Link className={cls} href={href(page + 1)}>Next</Link> : <span className={cn(cls, "opacity-40")}>Next</span>}
      </div>
    </div>
  );
}

export function NoCompany() {
  return (
    <div className="rounded-xl border border-dashed border-line p-10 text-center">
      <p className="text-sm text-muted">Create a company first. Everything in LeadGod works on behalf of a company.</p>
      <Link href="/app/companies" className="mt-4 inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">Add a company</Link>
    </div>
  );
}

export function Notice({ tone = "info", children }: { tone?: "info" | "warn" | "ok" | "bad"; children: React.ReactNode }) {
  const c = { info: "border-info/30 bg-info/10 text-info", warn: "border-warn/30 bg-warn/10 text-warn", ok: "border-ok/30 bg-ok/10 text-ok", bad: "border-bad/30 bg-bad/10 text-bad" }[tone];
  return <div className={cn("rounded-lg border px-3.5 py-2.5 text-sm", c)}>{children}</div>;
}

export const CLASS_TONE: Record<string, Tone> = { interested: "ok", meeting_request: "accent", question: "info", not_interested: "neutral", referral: "info", out_of_office: "neutral", unsubscribe: "bad", other: "neutral" };
