import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { MailCheck } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, EmptyState, Stat, Table, Td, Th, DemoBadge } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, NoCompany, Notice, Pagination } from "@/components/app/misc";
import { env } from "@/lib/core/env";
import { verificationProviderProblem } from "@/lib/verification/engine";
import { timeAgo } from "@/lib/utils";
import { LockedRow, PreviewBanner } from "@/components/app/preview-gate";
import { maskEmail, maskText, PREVIEW, tierOf } from "@/lib/app/preview-gate";
import { reverifyContact, setContactEmail } from "../actions/core";

const PAGE_SIZE = 20;
export default async function Verification({ searchParams }: { searchParams: Promise<Flashable & { status?: string; page?: string }> }) {
  const { company, ws, session } = await appContext();
  const guest = session.user.isGuest;
  const PAGE = guest ? PREVIEW.total : PAGE_SIZE;
  const sp = await searchParams;
  if (!company) return <NoCompany />;
  const page = guest ? 1 : Math.max(1, Number(sp.page) || 1);
  const C = schema.contacts, L = schema.discoveredCompanies;
  const base = and(eq(C.workspaceId, ws), eq(L.companyId, company.id), sql`${C.email} is not null`);
  const where = sp.status ? and(base, eq(C.emailStatus, sp.status as "VERIFIED")) : base;
  const tally = await db.select({ s: C.emailStatus, n: sql<number>`count(*)` }).from(C).innerJoin(L, eq(L.id, C.discoveredCompanyId)).where(base).groupBy(C.emailStatus);
  const t = Object.fromEntries(tally.map((x) => [x.s, Number(x.n)]));
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(C).innerJoin(L, eq(L.id, C.discoveredCompanyId)).where(where);
  const rows = await db.select({ c: C, l: L }).from(C).innerJoin(L, eq(L.id, C.discoveredCompanyId)).where(where).orderBy(desc(C.updatedAt)).limit(PAGE).offset((page - 1) * PAGE);
  const ver = rows.length ? await db.select().from(schema.emailVerifications).where(eq(schema.emailVerifications.workspaceId, ws)).orderBy(desc(schema.emailVerifications.verifiedAt)).limit(300) : [];
  const latest = new Map<string, (typeof ver)[number]>();
  for (const v of ver) if (v.contactId && !latest.has(v.contactId)) latest.set(v.contactId, v);
  const provider = env.ZEROBOUNCE_API_KEY ? "ZeroBounce" : env.REOON_API_KEY ? "Reoon" : null;
  return (
    <>
      <PageHeader title="Email verification" description="Only VERIFIED addresses are sendable. Verified means: valid syntax, working mail server, and either confirmed by a provider or published by the company itself." />
      <Flash ok={sp.ok} err={sp.err} />
      {provider && verificationProviderProblem() && <div className="mb-5"><Notice tone="warn">{verificationProviderProblem()!.provider} refused the request ({verificationProviderProblem()!.message}). Check the key in the server .env. Until it works, only addresses published on the company's own site count as verified.</Notice></div>}
      {!provider && <div className="mb-5"><Notice tone="info">No verification provider key is set (ZEROBOUNCE_API_KEY or REOON_API_KEY). Pattern-based guesses stay GUESS and can't be sent to. Addresses published on a company's own site are verified using DNS/MX checks only; mailboxes are not probed.</Notice></div>}
      <div className="mb-6 grid grid-cols-2 gap-3 lg:grid-cols-4">
        {(["VERIFIED", "RISKY", "GUESS", "INVALID"] as const).map((s) => <Link key={s} href={`/app/verification?status=${s}`}><Stat label={s.charAt(0) + s.slice(1).toLowerCase()} value={t[s] ?? 0} /></Link>)}
      </div>
      <Card>
        <form className="flex gap-2 border-b border-line p-4"><Select name="status" defaultValue={sp.status ?? ""} className="w-48" aria-label="Status"><option value="">All statuses</option>{["VERIFIED", "RISKY", "GUESS", "INVALID"].map((s) => <option key={s}>{s}</option>)}</Select><Button variant="secondary">Filter</Button></form>
        {guest && rows.length > 0 && <PreviewBanner total={Number(n)} noun="email addresses" />}
        {rows.length === 0 ? <EmptyState icon={<MailCheck />} title="No emails to verify" body="Emails are found and verified when leads are analysed." /> : (
          <Table><thead><tr><Th>Contact</Th><Th>Email</Th><Th>Status</Th><Th>Method</Th><Th>Mail server</Th><Th>Checked</Th><Th>Actions</Th></tr></thead>
            <tbody>{rows.map(({ c, l }, idx) => { const tier = guest ? tierOf(idx) : "open"; if (tier === "locked") return <LockedRow key={c.id} cols={7} />; const v = latest.get(c.id); return (
              <tr key={c.id} className="align-top hover:bg-raised/60">
                <Td><div className="font-medium">{tier === "partial" ? maskText(c.fullName) : c.fullName} {c.isDemo && <DemoBadge />}</div>{tier === "partial" ? <span className="text-xs text-muted">{maskText(l.name)}</span> : <Link className="text-xs text-muted hover:text-accent" href={`/app/leads/${l.id}`}>{l.name}</Link>}</Td>
                <Td className="font-mono text-xs">{tier === "partial" ? maskEmail(c.email) : c.email}</Td>
                <Td><EmailStatus s={c.emailStatus} />{v && <div className="mt-1 max-w-[220px] text-xs text-muted">{String(v.details.reason ?? "")}</div>}</Td>
                <Td className="text-xs text-muted">{v ? `${v.method} · ${v.provider}` : "n/a"}</Td>
                <Td className="text-xs text-muted">{v?.mxProvider ?? v?.mxHost ?? "n/a"}</Td>
                <Td className="whitespace-nowrap text-xs text-muted">{timeAgo(v?.verifiedAt)}</Td>
                <Td><div className="flex flex-col gap-2">
                  <form action={reverifyContact}><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value="/app/verification" /><Submit size="sm" variant="secondary">Re-verify</Submit></form>
                  <form action={setContactEmail} className="flex gap-1"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="back" value="/app/verification" /><Input name="email" placeholder="Other address" aria-label="Replace email" className="h-8 w-36 text-xs" /><Submit size="sm" variant="ghost">Set</Submit></form></div></Td>
              </tr>); })}</tbody></Table>)}
        {!guest && <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/verification" params={{ status: sp.status }} />}
      </Card>
    </>
  );
}
