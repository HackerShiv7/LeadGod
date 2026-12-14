import Link from "next/link";
import { Lock } from "lucide-react";
import { LOCKED_TEXT, PREVIEW } from "@/lib/app/preview-gate";

/** Shown above a list a guest is looking at: what is open, what is masked, what is locked. */
export function PreviewBanner({ total, noun }: { total: number; noun: string }) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line bg-accent/10 px-4 py-3 text-sm">
      <p className="text-ink-2">
        <b className="font-medium">Preview.</b> {total} real {noun} found. The first {PREVIEW.open} are open, the next {PREVIEW.partial - PREVIEW.open} are partly hidden, and the rest are locked.
      </p>
      <Link href="/sign-up?claim=1" className="inline-flex items-center gap-1.5 rounded-lg bg-accent px-3 py-1.5 text-sm font-medium text-white"><Lock className="h-3.5 w-3.5" />Unlock all with a free account</Link>
    </div>
  );
}

/** A locked table row. It holds no real data: the text is a constant and only blurred for looks. */
export function LockedRow({ cols }: { cols: number }) {
  return (
    <tr className="select-none">
      <td colSpan={cols} className="px-4 py-3">
        <Link href="/sign-up?claim=1" className="flex items-center justify-between gap-3 text-muted" aria-label="Locked. Create a free account to unlock.">
          <span aria-hidden className="blur-[5px]">{LOCKED_TEXT} &nbsp; {LOCKED_TEXT} &nbsp; {LOCKED_TEXT}</span>
          <span className="inline-flex shrink-0 items-center gap-1.5 text-xs"><Lock className="h-3.5 w-3.5" />Locked</span>
        </Link>
      </td>
    </tr>
  );
}
