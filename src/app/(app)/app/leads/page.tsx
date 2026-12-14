import Link from "next/link";
import { and, desc, eq, like, or, sql } from "drizzle-orm";
import { Search, Users } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, DemoBadge, EmptyState, Table, Td, Th, Badge } from "@/components/ui/card";
import { Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { FitScore, NoCompany, Pagination, StatusBadge } from "@/components/app/misc";
import { timeAgo } from "@/lib/utils";
import { Flash } from "@/components/app/flash";
import { LockedRow, PreviewBanner } from "@/components/app/preview-gate";
import { maskText, PREVIEW, tierOf } from "@/lib/app/preview-gate";
import { SIGNAL_LABELS, type SignalType } from "@/lib/discovery/plain";

const PAGE_SIZE = 20;
export default async function Leads({ searchParams }: { searchParams: Promise<{ q?: string; status?: string; page?: string; signal?: string; ok?: string; err?: string }> }) {
  const { company, ws, session } = await appContext();
  const guest = session.user.isGuest;
  const PAGE = guest ? PREVIEW.total : PAGE_SIZE;
  const sp = await searchParams;
  if (!company) return <NoCompany />;
  const page = guest ? 1 : Math.max(1, Number(sp.page) || 1);
  const L = schema.discoveredCompanies;
  const wanted = (guest ? "" : (sp.signal ?? "")).split(",").filter((x): x is SignalType => x in SIGNAL_LABELS);
  const bs = schema.buyingSignals;
  const where = and(
    ...wanted.map((t) => sql`exists (select 1 from ${bs} where ${bs.discoveredCompanyId} = ${L.id} and ${bs.type} = ${t})`),eq(L.workspaceId, ws), eq(L.companyId, company.id), sp.status && !guest ? eq(L.status, sp.status as "new") : undefined, sp.q && !guest ? or(like(L.name, `%${sp.q}%`), like(L.domain, `%${sp.q}%`), like(L.city, `%${sp.q}%`)) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(L).where(where);
  const rows = await db.select().from(L).where(where).orderBy(desc(sql`coalesce(${L.fitScore}, 0)`), desc(L.firstDiscoveredAt)).limit(PAGE).offset((page - 1) * PAGE);
  const sigCounts = new Map((await db.select({ id: schema.buyingSignals.discoveredCompanyId, n: sql<number>`count(*)` }).from(schema.buyingSignals).where(eq(schema.buyingSignals.workspaceId, ws)).groupBy(schema.buyingSignals.discoveredCompanyId)).map((r) => [r.id, Number(r.n)]));
  return (
    <>
      <PageHeader title="Leads" description={`${n} lead(s) discovered for ${company.name}.`} />
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        {guest && rows.length > 0 && <PreviewBanner total={Number(n)} noun="companies" />}
        {!guest && <form className="flex flex-wrap gap-2 border-b border-line p-4">
          <div className="relative min-w-[200px] flex-1"><Search className="pointer-events-none absolute left-3 top-3 h-4 w-4 text-muted" /><Input name="q" defaultValue={sp.q} placeholder="Search name, domain or city" className="pl-9" aria-label="Search leads" /></div>
          <Select name="status" defaultValue={sp.status ?? ""} className="w-44" aria-label="Status"><option value="">All statuses</option>{["new", "analyzed", "enriched", "qualified", "disqualified", "error"].map((s) => <option key={s} value={s}>{s}</option>)}</Select>
          <Select name="signal" defaultValue={wanted[0] ?? ""} className="w-48" aria-label="Buying signal"><option value="">Any signal</option>{(Object.keys(SIGNAL_LABELS) as SignalType[]).map((t) => <option key={t} value={t}>{SIGNAL_LABELS[t]}</option>)}</Select>
          <Button variant="secondary">Filter</Button>
        </form>}
        {rows.length === 0 ? <EmptyState icon={<Users />} title={sp.q || sp.status || wanted.length ? "No leads match these filters" : "No leads yet"} body={sp.q || sp.status || wanted.length ? "Clear the filters to see everything." : "Run discovery to find companies that fit your profile."} action={<Link href={sp.q || sp.status || wanted.length ? "/app/leads" : "/app/discovery"} className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">{sp.q || sp.status || wanted.length ? "Clear filters" : "Run discovery"}</Link>} /> : (
          <Table>
            <thead><tr><Th>Company</Th><Th>Location</Th><Th>Source</Th><Th>Signals</Th><Th>Fit</Th><Th>Status</Th><Th>Checked</Th></tr></thead>
            <tbody>{rows.map((r, idx) => { const tier = guest ? tierOf(idx) : "open"; if (tier === "locked") return <LockedRow key={r.id} cols={7} />; return (
              <tr key={r.id} className="hover:bg-raised/60">
                <Td>{tier === "partial" ? <span className="font-medium">{maskText(r.name)}</span> : <Link href={`/app/leads/${r.id}`} className="font-medium hover:text-accent">{r.name}</Link>} {r.isDemo && <DemoBadge />}<div className="text-xs text-muted">{r.domain ? (tier === "partial" ? maskText(r.domain) : r.domain) : "no website"}</div></Td>
                <Td className="text-muted">{[r.city, r.region, r.country].filter(Boolean).join(", ") || "n/a"}</Td>
                <Td><Badge>{r.source}</Badge></Td>
                <Td className="tnum">{sigCounts.get(r.id) ?? 0}</Td>
                <Td><FitScore score={r.fitScore} /></Td>
                <Td><StatusBadge s={r.status} /></Td>
                <Td className="whitespace-nowrap text-muted">{r.analyzedAt ? `${timeAgo(r.analyzedAt)}${r.isDemo ? "" : " (live)"}` : "not yet"}</Td>
              </tr>); })}</tbody>
          </Table>
        )}
        {!guest && <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/leads" params={{ q: sp.q, status: sp.status, signal: wanted.join(",") || undefined }} />}
      </Card>
    </>
  );
}
