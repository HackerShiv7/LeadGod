import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { ArrowRight, Check, Circle, Compass, Inbox, Megaphone, Users } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { metrics, lastDays, dailySeries } from "@/lib/automation/analytics";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, Stat, EmptyState } from "@/components/ui/card";
import { Flash, type Flashable } from "@/components/app/flash";
import { TrendChart } from "@/components/app/charts";
import { timeAgo, pct } from "@/lib/utils";
import { features } from "@/lib/core/env";

export default async function Overview({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws, company, session } = await appContext();
  const q = await searchParams;
  const counts = async (t: typeof schema.discoveredCompanies | typeof schema.campaigns | typeof schema.emailAccounts | typeof schema.leadBriefs) =>
    Number((await db.select({ n: sql<number>`count(*)` }).from(t as typeof schema.campaigns).where(eq((t as typeof schema.campaigns).workspaceId, ws)))[0].n);
  const [leads, camps, boxes, briefs] = await Promise.all([counts(schema.discoveredCompanies), counts(schema.campaigns), counts(schema.emailAccounts), counts(schema.leadBriefs)]);
  const m = await metrics(ws, lastDays(30));
  const series = await dailySeries(ws, 14);
  const feed = await db.select().from(schema.activityLogs).where(eq(schema.activityLogs.workspaceId, ws)).orderBy(desc(schema.activityLogs.createdAt)).limit(8);
  const [{ n: pending }] = await db.select({ n: sql<number>`count(*)` }).from(schema.campaigns).where(and(eq(schema.campaigns.workspaceId, ws), eq(schema.campaigns.status, "pending_approval")));
  const [{ n: attention }] = await db.select({ n: sql<number>`count(*)` }).from(schema.conversations).where(and(eq(schema.conversations.workspaceId, ws), eq(schema.conversations.needsAttention, true)));

  const steps = [
    { done: Boolean(company), label: "Add your company", href: "/app/companies" },
    { done: briefs > 0, label: "Write a lead brief", href: "/app/briefs" },
    { done: leads > 0, label: "Run discovery", href: "/app/discovery" },
    { done: boxes > 0, label: "Connect a mailbox (or a dry-run one)", href: "/app/integrations" },
    { done: camps > 0, label: "Review and start a campaign", href: "/app/campaigns" },
  ];
  const allDone = steps.every((s) => s.done);

  return (
    <>
      <PageHeader title={`Welcome back, ${session.user.name.split(" ")[0]}`} description="Last 30 days, from stored events only. Demo and simulated activity is excluded." />
      <Flash {...q} />
      {!allDone && (
        <Card className="mb-6">
          <CardHeader title="Get to your first campaign" description="Nothing is sent until you approve a campaign." />
          <ul className="divide-y divide-line">
            {steps.map((s) => (
              <li key={s.label}>
                <Link href={s.href} className="flex items-center gap-3 px-5 py-3 text-sm hover:bg-raised">
                  {s.done ? <Check className="h-4 w-4 text-ok" /> : <Circle className="h-4 w-4 text-muted" />}
                  <span className={s.done ? "text-muted line-through" : ""}>{s.label}</span>
                  {!s.done && <ArrowRight className="ml-auto h-4 w-4 text-muted" />}
                </Link>
              </li>
            ))}
          </ul>
        </Card>
      )}
      {(pending > 0 || attention > 0) && (
        <div className="mb-6 grid gap-3 sm:grid-cols-2">
          {pending > 0 && <Link href="/app/campaigns" className="flex items-center gap-3 rounded-xl border border-warn/30 bg-warn/10 p-4 text-sm text-warn"><Megaphone className="h-4 w-4" />{pending} campaign(s) waiting for your approval<ArrowRight className="ml-auto h-4 w-4" /></Link>}
          {attention > 0 && <Link href="/app/conversations" className="flex items-center gap-3 rounded-xl border border-info/30 bg-info/10 p-4 text-sm text-info"><Inbox className="h-4 w-4" />{attention} conversation(s) need a reply<ArrowRight className="ml-auto h-4 w-4" /></Link>}
        </div>
      )}
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Stat label="Leads discovered" value={m.discovered} sub={`${m.qualified} qualified`} />
        <Stat label="Emails sent" value={m.sent} sub={m.sent ? `${pct(m.delivered, m.sent)}% not bounced` : "none yet"} />
        <Stat label="Replies" value={m.replies} sub={m.sent ? `${pct(m.replies, m.sent)}% reply rate` : "none yet"} />
        <Stat label="Interested" value={m.positive} sub={`${m.meetings} meeting request(s)`} />
      </div>
      <div className="mt-6 grid gap-6 lg:grid-cols-[1.6fr_1fr]">
        <Card>
          <CardHeader title="Discovery and sending, last 14 days" />
          <CardBody>{leads + m.sent > 0 ? <TrendChart data={series} keys={[{ key: "discovered", label: "Discovered" }, { key: "sent", label: "Sent" }, { key: "replies", label: "Replies" }]} /> :
            <EmptyState icon={<Compass />} title="No activity yet" body="Run discovery to start filling this chart. It only ever shows real stored events." action={<Link href="/app/discovery" className="inline-flex h-10 items-center rounded-lg bg-accent px-4 text-sm font-medium text-accent-fg">Run discovery</Link>} />}</CardBody>
        </Card>
        <Card>
          <CardHeader title="Recent activity" />
          {feed.length ? <ul className="divide-y divide-line">{feed.map((a) => <li key={a.id} className="px-5 py-3 text-sm"><div>{a.message}</div><div className="mt-0.5 text-xs text-muted">{timeAgo(a.createdAt)}</div></li>)}</ul> :
            <EmptyState icon={<Users />} title="Nothing yet" body="Discovery, analysis and sending events show up here." />}
        </Card>
      </div>
      <p className="mt-6 text-xs text-muted">Providers: AI {features.ai() ? "configured" : "not configured (template mode)"} · Exa {features.exa() ? "configured" : "off"} · OpenStreetMap always available.</p>
    </>
  );
}
