import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { Radar } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, EmptyState, Table, Td, Th, Badge, DemoBadge } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { NoCompany, Pagination } from "@/components/app/misc";
import { formatDate } from "@/lib/utils";

const PAGE = 25;
export default async function Signals({ searchParams }: { searchParams: Promise<{ type?: string; page?: string }> }) {
  const { company, ws } = await appContext();
  const sp = await searchParams;
  if (!company) return <NoCompany />;
  const page = Math.max(1, Number(sp.page) || 1);
  const S = schema.buyingSignals, L = schema.discoveredCompanies;
  const where = and(eq(S.workspaceId, ws), eq(L.companyId, company.id), sp.type ? eq(S.type, sp.type) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(S).innerJoin(L, eq(L.id, S.discoveredCompanyId)).where(where);
  const types = await db.select({ t: S.type, n: sql<number>`count(*)` }).from(S).innerJoin(L, eq(L.id, S.discoveredCompanyId)).where(and(eq(S.workspaceId, ws), eq(L.companyId, company.id))).groupBy(S.type);
  const rows = await db.select({ s: S, l: L }).from(S).innerJoin(L, eq(L.id, S.discoveredCompanyId)).where(where).orderBy(desc(S.confidence), desc(S.detectedAt)).limit(PAGE).offset((page - 1) * PAGE);
  return (
    <>
      <PageHeader title="Buying signals" description="Observations from public websites, each with evidence, a source and a confidence. “Not found” means not found on the pages checked." />
      <Card>
        <form className="flex gap-2 border-b border-line p-4"><Select name="type" defaultValue={sp.type ?? ""} className="w-64" aria-label="Signal type"><option value="">All signal types</option>{types.map((t) => <option key={t.t} value={t.t}>{t.t.replace(/_/g, " ")} ({t.n})</option>)}</Select><Button variant="secondary">Filter</Button></form>
        {rows.length === 0 ? <EmptyState icon={<Radar />} title="No signals yet" body="Signals are detected when a lead's website is analysed." action={<Link href="/app/leads" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">View leads</Link>} /> : (
          <Table><thead><tr><Th>Signal</Th><Th>Company</Th><Th>Evidence</Th><Th>Confidence</Th><Th>Found</Th></tr></thead>
            <tbody>{rows.map(({ s, l }) => (
              <tr key={s.id} className="align-top hover:bg-raised/60">
                <Td className="font-medium">{s.name}</Td>
                <Td><Link className="hover:text-accent" href={`/app/leads/${l.id}`}>{l.name}</Link> {l.isDemo && <DemoBadge />}</Td>
                <Td className="max-w-md text-muted">{s.evidence}<div className="mt-1 truncate text-xs">{s.sourceUrl}</div></Td>
                <Td><Badge tone={s.confidence >= 0.75 ? "ok" : "warn"}>{Math.round(s.confidence * 100)}%</Badge></Td>
                <Td className="whitespace-nowrap text-muted">{formatDate(s.detectedAt)}</Td>
              </tr>))}</tbody></Table>)}
        <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/signals" params={{ type: sp.type }} />
      </Card>
    </>
  );
}
