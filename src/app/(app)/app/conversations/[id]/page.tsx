import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { ShieldAlert } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, Badge } from "@/components/ui/card";
import { Textarea, Field } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { Notice, CLASS_TONE } from "@/components/app/misc";
import { cn, formatDateTime } from "@/lib/utils";
import { approveReplyDraft, closeConversation, dismissReplyDraft, simulateInbound } from "../../actions/outreach";

export default async function Thread({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Flashable> }) {
  const { ws } = await appContext();
  const { id } = await params;
  const q = await searchParams;
  const [c] = await db.select().from(schema.conversations).where(and(eq(schema.conversations.id, id), eq(schema.conversations.workspaceId, ws)));
  if (!c) notFound();
  const [msgs, replies, [acct]] = await Promise.all([
    db.select().from(schema.emailMessages).where(eq(schema.emailMessages.conversationId, id)).orderBy(asc(schema.emailMessages.createdAt)),
    db.select().from(schema.replies).where(eq(schema.replies.conversationId, id)).orderBy(asc(schema.replies.receivedAt)),
    c.emailAccountId ? db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.id, c.emailAccountId)) : Promise.resolve([]),
  ]);
  const latest = [...replies].reverse().find((r) => r.draftStatus === "suggested" || (r.sensitive && r.draftStatus === "none"));
  return (
    <>
      <PageHeader title={c.subject} description={c.counterpartEmail} actions={<>{c.classification && <Badge tone={CLASS_TONE[c.classification]}>{c.classification.replace(/_/g, " ")}</Badge>}
        <form action={closeConversation}><input type="hidden" name="id" value={id} /><input type="hidden" name="close" value={c.status === "open" ? "1" : "0"} /><Submit size="sm" variant="secondary">{c.status === "open" ? "Close" : "Reopen"}</Submit></form></>} />
      <Flash {...q} />
      {c.escalated && <div className="mb-5"><Notice tone="bad"><ShieldAlert className="mr-1.5 inline h-4 w-4" /><b>Escalated: </b>{c.escalationReason}. The AI will not answer this. Handle it yourself from your mailbox.</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="space-y-3">
          {msgs.map((m) => {
            const r = replies.find((x) => x.emailMessageId === m.id);
            const inbound = m.direction === "inbound";
            return (
              <div key={m.id} className={cn("max-w-[92%] rounded-xl border p-4 text-sm", inbound ? "border-line bg-surface" : "ml-auto border-accent/30 bg-accent/10")}>
                <div className="mb-1.5 flex flex-wrap items-center gap-2 text-xs text-muted"><b className="text-fg">{inbound ? m.fromEmail : "You"}</b><span>{formatDateTime(m.sentAt ?? m.createdAt)}</span>{m.status === "simulated" && <Badge tone="warn">Simulated</Badge>}{m.status === "queued" && <Badge tone="info">Queued</Badge>}{r && <Badge tone={CLASS_TONE[r.classification]}>{r.classification.replace(/_/g, " ")} · {Math.round(r.confidence * 100)}% ({r.classifiedBy})</Badge>}</div>
                <p className="whitespace-pre-wrap leading-relaxed">{m.body}</p>
              </div>
            );
          })}
        </div>
        <div className="space-y-6">
          {latest && !latest.sensitive && latest.suggestedDraft && (
            <Card>
              <CardHeader title="Suggested reply" description="A draft. Edit it, then approve. Nothing is sent without your click." />
              <form action={approveReplyDraft} className="space-y-3 p-5">
                <input type="hidden" name="conversationId" value={id} /><input type="hidden" name="replyId" value={latest.id} />
                <Textarea name="body" defaultValue={latest.suggestedDraft} rows={8} aria-label="Reply" />
                <div className="flex gap-2"><Submit className="flex-1">Approve and send</Submit></div>
              </form>
              <form action={dismissReplyDraft} className="border-t border-line p-3"><input type="hidden" name="conversationId" value={id} /><input type="hidden" name="replyId" value={latest.id} /><Submit variant="ghost" size="sm">Dismiss, I'll handle it</Submit></form>
            </Card>
          )}
          {c.needsAttention && !latest?.suggestedDraft && <form action={dismissReplyDraft}><input type="hidden" name="conversationId" value={id} /><input type="hidden" name="replyId" value={replies[replies.length - 1]?.id ?? ""} /><Submit variant="secondary" className="w-full">Mark as handled</Submit></form>}
          {acct?.provider === "dryrun" && (
            <Card>
              <CardHeader title="Simulate a reply" description="Rehearsal only. This thread was sent through the dry-run mailbox." />
              <form action={simulateInbound} className="space-y-3 p-5"><input type="hidden" name="conversationId" value={id} />
                <Field label="Pretend the recipient wrote"><Textarea name="body" rows={4} defaultValue="Sounds interesting. Can you send me some pricing?" /></Field>
                <Submit variant="secondary" className="w-full">Inject simulated reply</Submit></form>
            </Card>
          )}
          <Card><CardBody className="space-y-1 text-xs text-muted"><div>Mailbox: {acct?.email ?? "removed"}</div><div>Status: {c.status}</div><div>Last activity: {formatDateTime(c.lastMessageAt)}</div></CardBody></Card>
        </div>
      </div>
    </>
  );
}
