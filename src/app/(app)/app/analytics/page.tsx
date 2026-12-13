import Link from "next/link";
import { BarChart3 } from "lucide-react";
import { appContext } from "@/lib/app/context";
import { campaignPerformance, dailySeries, lastDays, metrics } from "@/lib/automation/analytics";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, EmptyState, Stat, Table, Td, Th } from "@/components/ui/card";
import { Notice, StatusBadge } from "@/components/app/misc";
import { BarsChart, TrendChart } from "@/components/app/charts";
import { pct } from "@/lib/utils";

export default async function Analytics({ searchParams }: { searchParams: Promise<{ days?: string }> }) {
  const { ws, companies } = await appContext();
  const days = [7, 30, 90].includes(Number((await searchParams).days)) ? Number((await searchParams).days) : 30;
  const m = await metrics(ws, lastDays(days));
  const series = await dailySeries(ws, Math.min(days, 30));
  const perf = await campaignPerformance(ws);
  const byCompany = await Promise.all(companies.map(async (c) => ({ name: c.name, ...(await metrics(ws, lastDays(days), c.id)) })));
  const empty = m.discovered + m.sent + m.replies === 0;
  const weekly: { week: string; discovered: number; sent: number; replies: number }[] = [];
  for (let i = 0; i < series.length; i += 7) { const w = series.slice(i, i + 7); weekly.push({ week: w[0].date.slice(5), discovered: w.reduce((a, x) => a + x.discovered, 0), sent: w.reduce((a, x) => a + x.sent, 0), replies: w.reduce((a, x) => a + x.replies, 0) }); }
  return (
    <>
      <PageHeader title="Analytics" description="Computed from events stored in your database. Demo leads and simulated (dry-run) sends are excluded." actions={<div className="flex gap-1 rounded-lg border border-line p-0.5 text-sm">{[7, 30, 90].map((d) => <Link key={d} href={`/app/analytics?days=${d}`} className={`rounded-md px-3 py-1 ${d === days ? "bg-accent/15 text-fg" : "text-muted hover:text-fg"}`}>{d}d</Link>)}</div>} />
      {empty ? <Card><EmptyState icon={<BarChart3 />} title="No real activity in this period" body="Charts fill in as you discover leads, send emails and receive replies. Nothing here is estimated." action={<Link href="/app/discovery" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">Run discovery</Link>} /></Card> : (
        <>
          <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
            <Stat label="Discovered" value={m.discovered} sub={`${pct(m.qualified, m.analyzed)}% of analysed qualified`} />
            <Stat label="Delivery rate" value={m.sent ? `${pct(m.delivered, m.sent)}%` : "n/a"} sub={`${m.sent} sent, ${m.bounced} bounced`} />
            <Stat label="Reply rate" value={m.sent ? `${pct(m.replies, m.sent)}%` : "n/a"} sub={`${m.replies} real replies`} />
            <Stat label="Positive reply rate" value={m.sent ? `${pct(m.positive, m.sent)}%` : "n/a"} sub={`${m.interested} interested · ${m.meetings} meeting`} />
          </div>
          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card><CardHeader title="Daily trend" /><CardBody><TrendChart data={series} keys={[{ key: "discovered", label: "Discovered" }, { key: "qualified", label: "Qualified" }, { key: "sent", label: "Sent" }, { key: "replies", label: "Replies" }]} /></CardBody></Card>
            <Card><CardHeader title="Weekly" /><CardBody><BarsChart data={weekly} xKey="week" keys={[{ key: "discovered", label: "Discovered" }, { key: "sent", label: "Sent" }, { key: "replies", label: "Replies" }]} /></CardBody></Card>
          </div>
          <Card className="mt-6"><CardHeader title="Campaign performance" />
            {perf.length === 0 ? <CardBody className="text-sm text-muted">No campaigns yet.</CardBody> : <Table><thead><tr><Th>Campaign</Th><Th>Status</Th><Th>Leads</Th><Th>Sent</Th><Th>Bounced</Th><Th>Replied</Th><Th>Reply rate</Th></tr></thead><tbody>{perf.map((p) => <tr key={p.id}><Td><Link className="hover:text-accent" href={`/app/campaigns/${p.id}`}>{p.name}</Link></Td><Td><StatusBadge s={p.status} /></Td><Td className="tnum">{p.leads}</Td><Td className="tnum">{p.sent}</Td><Td className="tnum">{p.bounced}</Td><Td className="tnum">{p.replied}</Td><Td className="tnum">{p.sent ? `${pct(p.replied, p.sent)}%` : "n/a"}</Td></tr>)}</tbody></Table>}</Card>
          {byCompany.length > 1 && <Card className="mt-6"><CardHeader title="Company comparison" /><Table><thead><tr><Th>Company</Th><Th>Discovered</Th><Th>Qualified</Th><Th>Sent</Th><Th>Replies</Th><Th>Positive</Th></tr></thead><tbody>{byCompany.map((c) => <tr key={c.name}><Td>{c.name}</Td><Td className="tnum">{c.discovered}</Td><Td className="tnum">{c.qualified}</Td><Td className="tnum">{c.sent}</Td><Td className="tnum">{c.replies}</Td><Td className="tnum">{c.positive}</Td></tr>)}</tbody></Table></Card>}
          <div className="mt-4"><Notice tone="info">Reply and delivery rates count only messages actually delivered through a real mailbox.</Notice></div>
        </>
      )}
    </>
  );
}
