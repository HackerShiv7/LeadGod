import Link from "next/link";
import { and, desc, eq } from "drizzle-orm";
import { Megaphone, Plus } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { campaignPerformance } from "@/lib/automation/analytics";
import { PageHeader } from "@/components/app/page-header";
import { Card, EmptyState, Table, Td, Th } from "@/components/ui/card";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany, StatusBadge } from "@/components/app/misc";
import { timeAgo } from "@/lib/utils";
import { createCampaign } from "../actions/outreach";

export default async function Campaigns({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company, ws } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const camps = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.workspaceId, ws), eq(schema.campaigns.companyId, company.id))).orderBy(desc(schema.campaigns.createdAt));
  const perf = new Map((await campaignPerformance(ws)).map((p) => [p.id, p]));
  return (
    <>
      <PageHeader title="Campaigns" description="Every campaign starts as a draft. You review each lead and email, then explicitly click “Create and Start Campaign”."
        actions={<form action={createCampaign}><Submit><Plus className="h-4 w-4" />New campaign</Submit></form>} />
      <Flash {...q} />
      <Card>
        {camps.length === 0 ? <EmptyState icon={<Megaphone />} title="No campaigns yet" body="Add a verified lead to a draft campaign from the Leads page, or create an empty campaign here." action={<Link href="/app/leads" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">View leads</Link>} /> : (
          <Table><thead><tr><Th>Campaign</Th><Th>Status</Th><Th>Leads</Th><Th>Sent</Th><Th>Simulated</Th><Th>Replied</Th><Th>Created</Th></tr></thead>
            <tbody>{camps.map((c) => { const p = perf.get(c.id); return (
              <tr key={c.id} className="hover:bg-raised/60"><Td><Link href={`/app/campaigns/${c.id}`} className="font-medium hover:text-accent">{c.name}</Link></Td><Td><StatusBadge s={c.status} /></Td>
                <Td className="tnum">{p?.leads ?? 0}</Td><Td className="tnum">{p?.sent ?? 0}</Td><Td className="tnum text-muted">{p?.simulated ?? 0}</Td><Td className="tnum">{p?.replied ?? 0}</Td><Td className="text-muted">{timeAgo(c.createdAt)}</Td></tr>); })}</tbody></Table>)}
      </Card>
    </>
  );
}
