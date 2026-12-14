import Link from "next/link";
import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { UserSearch } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, DemoBadge, EmptyState, Table, Td, Th } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, FitScore, NoCompany, Pagination } from "@/components/app/misc";
import { LockedRow, PreviewBanner } from "@/components/app/preview-gate";
import { maskEmail, maskText, PREVIEW, tierOf } from "@/lib/app/preview-gate";

const PAGE_SIZE = 20;
export default async function People({ searchParams }: { searchParams: Promise<Flashable & { q?: string; page?: string }> }) {
  const { company, ws, session } = await appContext();
  const guest = session.user.isGuest;
  const PAGE = guest ? PREVIEW.total : PAGE_SIZE;
  const sp = await searchParams;
  if (!company) return <NoCompany />;
  const page = guest ? 1 : Math.max(1, Number(sp.page) || 1);
  const C = schema.contacts, L = schema.discoveredCompanies;
  const where = and(eq(C.workspaceId, ws), eq(L.companyId, company.id), sp.q && !guest ? or(like(C.fullName, `%${sp.q}%`), like(C.title, `%${sp.q}%`), like(L.name, `%${sp.q}%`)) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(C).innerJoin(L, eq(L.id, C.discoveredCompanyId)).where(where);
  const rows = await db.select({ c: C, l: L }).from(C).innerJoin(L, eq(L.id, C.discoveredCompanyId)).where(where).orderBy(desc(C.fitScore)).limit(PAGE).offset((page - 1) * PAGE);
  return (
    <>
      <PageHeader title="People & enrichment" description="Decision-makers taken from each company's public pages, with their source and a fit score. Nobody is invented." />
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        {guest && rows.length > 0 && <PreviewBanner total={Number(n)} noun="people" />}
        {!guest && <form className="flex gap-2 border-b border-line p-4"><Input name="q" defaultValue={sp.q} placeholder="Search name, title or company" aria-label="Search people" /><Button variant="secondary">Search</Button></form>}
        {rows.length === 0 ? <EmptyState icon={<UserSearch />} title="No contacts yet" body="Contacts appear after leads are analysed. Run discovery first." action={<Link href="/app/discovery" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">Run discovery</Link>} /> : (
          <Table><thead><tr><Th>Person</Th><Th>Company</Th><Th>Seniority</Th><Th>Source</Th><Th>Fit</Th><Th>Email</Th></tr></thead>
            <tbody>{rows.map(({ c, l }, idx) => { const tier = guest ? tierOf(idx) : "open"; if (tier === "locked") return <LockedRow key={c.id} cols={6} />; return (
              <tr key={c.id} className="hover:bg-raised/60">
                <Td><div className="font-medium">{tier === "partial" ? maskText(c.fullName) : c.fullName} {c.isDemo && <DemoBadge />}</div><div className="text-xs text-muted">{c.title || "n/a"}</div></Td>
                <Td>{tier === "partial" ? maskText(l.name) : <Link className="hover:text-accent" href={`/app/leads/${l.id}`}>{l.name}</Link>}</Td>
                <Td className="capitalize text-muted">{c.seniority}</Td>
                <Td className="max-w-[220px] truncate text-xs text-muted" title={c.contactSource}>{c.contactSource}</Td>
                <Td><FitScore score={c.fitScore} /></Td>
                <Td><div className="font-mono text-xs">{c.email ? (tier === "partial" ? maskEmail(c.email) : c.email) : "none"}</div><EmailStatus s={c.emailStatus} /></Td>
              </tr>); })}</tbody></Table>)}
        {!guest && <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/people" params={{ q: sp.q }} />}
      </Card>
    </>
  );
}
