import { resolveTxt } from "node:dns/promises";

export type DomainAuth = { domain: string; spf: { ok: boolean; note: string }; dmarc: { ok: boolean; note: string }; dkim: { ok: boolean; note: string } };

const DKIM_SELECTORS = ["google", "selector1", "selector2", "default", "k1", "k2", "mail", "s1", "s2", "dkim", "mandrill", "smtp"];
const txt = async (name: string) => (await resolveTxt(name).catch(() => [] as string[][])).map((r) => r.join(""));

/** Reads the public DNS records that decide whether mail from a domain lands in the inbox. Nothing is changed. */
export async function checkDomainAuth(domain: string): Promise<DomainAuth> {
  const d = domain.toLowerCase().trim();
  const spfRec = (await txt(d)).find((t) => /^v=spf1\b/i.test(t));
  const dmarcRec = (await txt(`_dmarc.${d}`)).find((t) => /^v=DMARC1\b/i.test(t));
  let dkimSel = "";
  for (const s of DKIM_SELECTORS) { if ((await txt(`${s}._domainkey.${d}`)).some((t) => /v=DKIM1|p=/i.test(t))) { dkimSel = s; break; } }
  const policy = dmarcRec?.match(/\bp=(\w+)/i)?.[1]?.toLowerCase();
  return {
    domain: d,
    spf: spfRec ? { ok: true, note: /[-~]all\b/.test(spfRec) ? "SPF record found." : "SPF found, but it should end in ~all or -all." } : { ok: false, note: "No SPF record. Add one that lists your mail provider." },
    dmarc: dmarcRec ? { ok: policy !== undefined, note: policy === "none" ? "DMARC found with p=none (monitoring only). Move to quarantine once mail passes." : `DMARC found (p=${policy}).` } : { ok: false, note: "No DMARC record. Add _dmarc with v=DMARC1; p=none; rua=mailto:you@yourdomain." },
    dkim: dkimSel ? { ok: true, note: `DKIM key found (selector "${dkimSel}").` } : { ok: false, note: "No DKIM key found under common selectors. Turn on DKIM signing in your mail provider (Google Workspace or Microsoft 365 admin). A custom selector may exist that we cannot guess." },
  };
}
