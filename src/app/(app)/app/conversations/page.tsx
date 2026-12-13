import Link from "next/link";
import { and, desc, eq, sql } from "drizzle-orm";
import { Inbox } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, EmptyState, Badge } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Pagination, CLASS_TONE } from "@/components/app/misc";
import { timeAgo } from "@/lib/utils";

const PAGE = 25;
export default async function Conversations({ searchParams }: { searchParams: Promise<{ cls?: string; page?: string }> }) {
  const { ws } = await appContext();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const C = schema.conversations;
  const where = and(eq(C.workspaceId, ws), sp.cls === "awaiting" ? sql`${C.classification} is null` : sp.cls ? eq(C.classification, sp.cls) : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(C).where(where);
  const rows = await db.select({ c: C, p: schema.contacts.fullName }).from(C).leftJoin(schema.contacts, eq(schema.contacts.id, C.contactId)).where(where).orderBy(desc(C.needsAttention), desc(C.lastMessageAt)).limit(PAGE).offset((page - 1) * PAGE);
  return (
    <>
      <PageHeader title="Conversations" description="Replies to your outreach, threaded and classified. Suggested answers are drafts: you approve every one. Sensitive messages are escalated and never auto-answered." />
      <Card>
        <form className="flex gap-2 border-b border-line p-4"><Select name="cls" defaultValue={sp.cls ?? ""} className="w-56" aria-label="Classification"><option value="">All conversations</option><option value="awaiting">Awaiting reply</option>{Object.keys(CLASS_TONE).map((c) => <option key={c} value={c}>{c.replace(/_/g, " ")}</option>)}</Select><Button variant="secondary">Filter</Button></form>
        {rows.length === 0 ? <EmptyState icon={<Inbox />} title="No conversations yet" body="Threads appear when a campaign sends its first email. Replies get a classification and a suggested draft." /> : (
          <ul className="divide-y divide-line">{rows.map(({ c, p }) => (
            <li key={c.id}><Link href={`/app/conversations/${c.id}`} className="flex flex-wrap items-center gap-3 px-5 py-4 hover:bg-raised/60">
              {c.needsAttention && <span className="h-2 w-2 rounded-full bg-accent" aria-label="Needs attention" />}
              <div className="min-w-0 flex-1"><div className="truncate font-medium">{p ?? c.counterpartEmail}</div><div className="truncate text-sm text-muted">{c.subject}</div></div>
              {c.escalated && <Badge tone="bad">Escalated</Badge>}
              <Badge tone={c.classification ? CLASS_TONE[c.classification] : "neutral"}>{c.classification ? c.classification.replace(/_/g, " ") : "awaiting reply"}</Badge>
              <span className="w-24 text-right text-xs text-muted">{timeAgo(c.lastMessageAt)}</span></Link></li>))}</ul>)}
        <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/conversations" params={{ cls: sp.cls }} />
      </Card>
    </>
  );
}
