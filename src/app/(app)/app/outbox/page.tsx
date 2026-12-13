import { and, desc, eq, sql } from "drizzle-orm";
import { Send } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, EmptyState, Table, Td, Th } from "@/components/ui/card";
import { Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { Pagination, StatusBadge } from "@/components/app/misc";
import { formatDateTime } from "@/lib/utils";
import { cancelMessage, sendNow } from "../actions/outreach";

const PAGE = 25;
export default async function Outbox({ searchParams }: { searchParams: Promise<Flashable & { status?: string; page?: string }> }) {
  const { ws } = await appContext();
  const sp = await searchParams;
  const page = Math.max(1, Number(sp.page) || 1);
  const E = schema.emailMessages;
  const where = and(eq(E.workspaceId, ws), eq(E.direction, "outbound"), sp.status ? eq(E.status, sp.status as "sent") : undefined);
  const [{ n }] = await db.select({ n: sql<number>`count(*)` }).from(E).where(where);
  const rows = await db.select().from(E).where(where).orderBy(desc(E.createdAt)).limit(PAGE).offset((page - 1) * PAGE);
  return (
    <>
      <PageHeader title="Email outbox" description="Every message with its status, Message-ID and any error. Simulated messages came from a dry-run mailbox and were never delivered."
        actions={<form action={sendNow}><Submit variant="secondary">Process queue now</Submit></form>} />
      <Flash ok={sp.ok} err={sp.err} />
      <Card>
        <form className="flex gap-2 border-b border-line p-4"><Select name="status" defaultValue={sp.status ?? ""} className="w-48" aria-label="Status"><option value="">All statuses</option>{["queued", "sending", "sent", "simulated", "failed", "bounced", "blocked", "cancelled"].map((s) => <option key={s}>{s}</option>)}</Select><Button variant="secondary">Filter</Button></form>
        {rows.length === 0 ? <EmptyState icon={<Send />} title="Nothing in the outbox" body="Messages appear here after you start a campaign." /> : (
          <Table><thead><tr><Th>To</Th><Th>Subject</Th><Th>Step</Th><Th>Status</Th><Th>When</Th><Th>Message-ID</Th><Th /></tr></thead>
            <tbody>{rows.map((m) => (
              <tr key={m.id} className="align-top hover:bg-raised/60">
                <Td className="font-mono text-xs">{m.toEmail}</Td><Td className="max-w-[260px] truncate">{m.subject}</Td><Td>{m.kind === "reply" ? "reply" : (m.step ?? 0) + 1}</Td>
                <Td><StatusBadge s={m.status} />{m.lastError && <div className="mt-1 max-w-[220px] text-xs text-bad">{m.lastError}</div>}{m.attempts > 1 && <div className="text-xs text-muted">{m.attempts} attempts</div>}</Td>
                <Td className="whitespace-nowrap text-xs text-muted">{formatDateTime(m.sentAt ?? m.scheduledFor)}</Td>
                <Td className="max-w-[160px] truncate font-mono text-[11px] text-muted" title={m.messageIdHeader ?? ""}>{m.messageIdHeader ?? "n/a"}</Td>
                <Td>{m.status === "queued" && <form action={cancelMessage}><input type="hidden" name="id" value={m.id} /><Submit size="sm" variant="ghost">Cancel</Submit></form>}</Td>
              </tr>))}</tbody></Table>)}
        <Pagination page={page} pages={Math.ceil(Number(n) / PAGE)} base="/app/outbox" params={{ status: sp.status }} />
      </Card>
    </>
  );
}
