import Link from "next/link";
import { Lock, Link2 } from "lucide-react";
import { Submit } from "@/components/app/submit";
import { createDemoLink } from "@/app/(app)/app/actions/demo";

/** Goes inside a form that has a booking-link field. Builds the public demo page and fills the field in. Locked for guests. */
export function DemoLinkButton({ back, guest, existing }: { back: string; guest: boolean; existing: boolean }) {
  if (guest) {
    return <Link href="/sign-up?claim=1" className="inline-flex items-center gap-2 text-xs text-muted hover:text-fg"><Lock className="h-3.5 w-3.5" /> Sign up to create your demo link in one click</Link>;
  }
  return (
    <>
      <input type="hidden" name="back" value={back} />
      <Submit type="submit" formAction={createDemoLink} variant="secondary" size="sm"><Link2 className="h-3.5 w-3.5" />{existing ? "Use my LeadGod demo link" : "Create my demo link in one click"}</Submit>
    </>
  );
}
