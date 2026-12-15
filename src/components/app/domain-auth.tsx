import { CheckCircle2, XCircle } from "lucide-react";
import { checkDomainAuth } from "@/lib/sending/dns-check";

/** Shows SPF, DKIM and DMARC for the domain of a sending mailbox. Read-only DNS lookups. */
export async function DomainAuth({ email }: { email: string }) {
  const domain = email.split("@")[1];
  if (!domain || /^(gmail|googlemail|outlook|hotmail|live|yahoo)\./i.test(domain)) return <p className="mt-3 text-xs text-muted">Personal mailbox ({domain}): its provider signs your mail. Use a domain of your own for outreach at scale.</p>;
  const r = await checkDomainAuth(domain);
  return (
    <ul className="mt-3 space-y-1 text-xs" aria-label={`Mail authentication for ${domain}`}>
      {([["SPF", r.spf], ["DKIM", r.dkim], ["DMARC", r.dmarc]] as const).map(([n, c]) => (
        <li key={n} className="flex items-start gap-2">{c.ok ? <CheckCircle2 className="mt-0.5 h-3.5 w-3.5 shrink-0 text-ok" /> : <XCircle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-bad" />}<span><span className="font-medium">{n}</span> <span className="text-muted">{c.note}</span></span></li>
      ))}
    </ul>
  );
}
