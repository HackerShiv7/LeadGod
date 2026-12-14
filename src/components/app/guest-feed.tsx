import Link from "next/link";
import { Lock } from "lucide-react";
import { LOCKED_TEXT, maskText, PREVIEW } from "@/lib/app/preview-gate";

type Row = { id: string; name: string; website: string | null; city: string | null };
const site = (w: string | null) => (w ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");

/** A thin bar that fills as the next group of ten arrives. */
function Loading({ have, label }: { have: number; label: string }) {
  const pct = Math.round((Math.min(have, 10) / 10) * 100);
  return (
    <div className="px-4 py-4" role="status" aria-label={`${label}: ${Math.min(have, 10)} of 10`}>
      <div className="mb-1.5 flex justify-between text-xs text-muted"><span>{label}</span><span>{Math.min(have, 10)} of 10</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-raised"><div className="h-full rounded-full bg-accent transition-all duration-300" style={{ width: `${pct}%` }} /></div>
    </div>
  );
}

/**
 * What a guest sees while the search runs: nothing until ten real companies are found, then those ten in full;
 * the next ten arrive masked, the last ten blurred. A bar shows progress toward each group.
 * Masking is done here on the server, so masked and locked rows carry no real value.
 */
export function GuestFeed({ rows, running }: { rows: Row[]; running: boolean }) {
  const n = rows.length;
  const open = rows.slice(0, PREVIEW.open);
  const partial = rows.slice(PREVIEW.open, PREVIEW.partial);
  const locked = Math.max(0, Math.min(n, PREVIEW.total) - PREVIEW.partial);
  // Once the search is over, show whatever was found instead of waiting for a group to fill.
  const showOpen = n >= PREVIEW.open || !running;
  return (
    <div>
      {showOpen ? (
        <ul className="divide-y divide-line">{open.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="truncate font-medium">{l.name}</div><div className="truncate text-xs text-muted">{[site(l.website), l.city].filter(Boolean).join(" · ")}</div></div></li>
        ))}</ul>
      ) : <Loading have={n} label="Finding your first 10 customers" />}
      {n >= PREVIEW.open && (n >= PREVIEW.partial || !running ? (
        partial.length > 0 && <ul className="divide-y divide-line border-t border-line">{partial.map((l) => (
          <li key={l.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="truncate font-medium">{maskText(l.name)}</div><div className="truncate text-xs text-muted">{maskText(site(l.website))}</div></div><span className="ml-auto text-xs text-muted">Partly hidden</span></li>
        ))}</ul>
      ) : <div className="border-t border-line"><Loading have={n - PREVIEW.open} label="Finding the next 10 (partly hidden)" /></div>)}
      {n >= PREVIEW.partial && (n >= PREVIEW.total || !running ? (
        locked > 0 && <Link href="/sign-up?claim=1" className="block select-none border-t border-line px-4 py-3 text-muted" aria-label="Locked. Create a free account to unlock.">
          <span aria-hidden className="block space-y-2 blur-[5px]">{Array.from({ length: Math.min(locked, 5) }).map((_, i) => <span key={i} className="block">{LOCKED_TEXT} &nbsp; {LOCKED_TEXT} &nbsp; {LOCKED_TEXT}</span>)}</span>
          <span className="mt-3 inline-flex items-center gap-1.5 text-xs"><Lock className="h-3.5 w-3.5" />{locked} more locked. Unlock with a free account</span>
        </Link>
      ) : <div className="border-t border-line"><Loading have={n - PREVIEW.partial} label="Finding the last 10 (locked)" /></div>)}
    </div>
  );
}
