import { CheckCircle2, AlertTriangle } from "lucide-react";
import { cn } from "@/lib/utils";

export type Flashable = { ok?: string; err?: string };
export function Flash({ ok, err }: Flashable) {
  if (!ok && !err) return null;
  return (
    <div role={err ? "alert" : "status"} className={cn("mb-5 flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm", err ? "border-bad/30 bg-bad/10 text-bad" : "border-ok/30 bg-ok/10 text-ok")}>
      {err ? <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /> : <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" />}
      <span>{err ?? ok}</span>
    </div>
  );
}
