import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge, Table, Td, Th } from "@/components/ui/card";
import { Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Button } from "@/components/ui/button";
import { Flash, type Flashable } from "@/components/app/flash";
import { formatDateTime } from "@/lib/utils";
import { env } from "@/lib/core/env";
import { addSuppression, removeSuppression } from "../actions/outreach";

export default async function Settings({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws, session } = await appContext();
  const q = await searchParams;
  const [supp, audit] = await Promise.all([
    db.select().from(schema.suppressionList).where(eq(schema.suppressionList.workspaceId, ws)).orderBy(desc(schema.suppressionList.createdAt)).limit(100),
    db.select().from(schema.auditLogs).where(eq(schema.auditLogs.workspaceId, ws)).orderBy(desc(schema.auditLogs.createdAt)).limit(25),
  ]);
  return (
    <>
      <PageHeader title="Settings" description={`Signed in as ${session.user.email} (${session.role}). Workspace: ${session.workspace.name}.`} />
      <Flash {...q} />
      {env.usingDevKey && <div className="mb-5 rounded-lg border border-warn/30 bg-warn/10 px-3.5 py-2.5 text-sm text-warn">ENCRYPTION_KEY isn't set, so a built-in development key is in use. Set a random 32-byte key in .env before storing real mailbox credentials.</div>}
      <div className="grid gap-6 lg:grid-cols-2">
        <Card><CardHeader title="Suppression list" description="Addresses and domains that must never be emailed. Unsubscribes and bounces are added automatically." />
          <form action={addSuppression} className="flex gap-2 border-b border-line p-4"><Input name="value" placeholder="name@example.com or example.com" aria-label="Email or domain" /><Submit variant="secondary">Add</Submit></form>
          {supp.length === 0 ? <div className="p-6 text-sm text-muted">Nothing suppressed yet.</div> : (
            <Table><thead><tr><Th>Value</Th><Th>Reason</Th><Th>Added</Th><Th /></tr></thead><tbody>{supp.map((s) => <tr key={s.id}><Td className="font-mono text-xs">{s.value}</Td><Td><Badge tone={s.reason === "unsubscribe" ? "bad" : "neutral"}>{s.reason}</Badge></Td><Td className="text-xs text-muted">{formatDateTime(s.createdAt)}</Td><Td><form action={removeSuppression}><input type="hidden" name="id" value={s.id} /><Button variant="ghost" size="sm">Remove</Button></form></Td></tr>)}</tbody></Table>)}</Card>
        <Card><CardHeader title="Audit log" description="Sensitive actions by you, the system and Autopilot." />
          {audit.length === 0 ? <div className="p-6 text-sm text-muted">No events yet.</div> : <ul className="divide-y divide-line text-sm">{audit.map((a) => <li key={a.id} className="flex flex-wrap items-center gap-2 px-5 py-2.5"><Badge tone={a.actorType === "user" ? "info" : "accent"}>{a.actorType}</Badge><span>{a.action}</span><span className="ml-auto text-xs text-muted">{formatDateTime(a.createdAt)}</span></li>)}</ul>}</Card>
      </div>
      <Card className="mt-6"><CardHeader title="Data and privacy" /><div className="space-y-2 p-5 text-sm text-muted">
        <p>Everything is stored in your local database file ({env.DATABASE_URL}). Delete a company in <b className="text-fg">Companies</b> to permanently remove its leads, contacts, campaigns and messages.</p>
        <p>API keys are read from <code className="text-xs">.env</code> on the server only. Mailbox credentials are encrypted and never sent to the browser.</p></div></Card>
    </>
  );
}
