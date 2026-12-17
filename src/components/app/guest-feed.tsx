import Link from "next/link";
import { Lock } from "lucide-react";
import { LOCKED_TEXT, maskText, PREVIEW } from "@/lib/app/preview-gate";

type Row = { id: string; name: string; website: string | null; city: string | null };
const site = (w: string | null) => (w ?? "").replace(/^https?:\/\//, "").replace(/\/$/, "");

/**
 * What a guest sees: companies appear as they are found. The first ten are in full, the next ten masked, the last ten blurred.
 * Masking is done here on the server, so masked and locked rows carry no real value.
 */
export function GuestFeed({ rows, running }: { rows: Row[]; running: boolean }) {
  const n = rows.length;
  const open = rows.slice(0, PREVIEW.open);
  const partial = rows.slice(PREVIEW.open, PREVIEW.partial);
  const locked = Math.max(0, Math.min(n, PREVIEW.total) - PREVIEW.partial);
  return (
    <div>
      {n === 0 && <p className="px-4 py-4 text-sm text-muted" role="status">{running ? "Searching…" : "No companies were found."}</p>}
      <ul className="divide-y divide-line">{open.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="truncate font-medium">{l.name}</div><div className="truncate text-xs text-muted">{[site(l.website), l.city].filter(Boolean).join(" · ")}</div></div></li>
      ))}</ul>
      {partial.length > 0 && <ul className="divide-y divide-line border-t border-line">{partial.map((l) => (
        <li key={l.id} className="flex flex-wrap items-center gap-3 p-4 text-sm"><div className="min-w-0"><div className="truncate font-medium">{maskText(l.name)}</div><div className="truncate text-xs text-muted">{maskText(site(l.website))}</div></div><span className="ml-auto text-xs text-muted">Partly hidden</span></li>
      ))}</ul>}
      {locked > 0 && <Link href="/sign-up?claim=1" className="block select-none border-t border-line px-4 py-3 text-muted" aria-label="Locked. Create a free account to unlock.">
        <span aria-hidden className="block space-y-2 blur-[5px]">{Array.from({ length: Math.min(locked, 5) }).map((_, i) => <span key={i} className="block">{LOCKED_TEXT} &nbsp; {LOCKED_TEXT} &nbsp; {LOCKED_TEXT}</span>)}</span>
        <span className="mt-3 inline-flex items-center gap-1.5 text-xs"><Lock className="h-3.5 w-3.5" />{locked} more locked. Unlock with a free account</span>
      </Link>}
    </div>
  );
}
