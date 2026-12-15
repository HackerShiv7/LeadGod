import { eq } from "drizzle-orm";
import { DomainAuth } from "@/components/app/domain-auth";
import { Mail, Plug } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge, EmptyState } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { Notice } from "@/components/app/misc";
import { env, features } from "@/lib/core/env";
import { timeAgo } from "@/lib/utils";
import { addDryRunMailbox, addSmtpMailbox, deleteMailbox, syncMailboxNow, updateMailbox } from "../actions/outreach";

const DAYS = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
export default async function Integrations({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws } = await appContext();
  const q = await searchParams;
  const accts = await db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.workspaceId, ws));
  const providers = [
    ["AI model (OpenAI-compatible)", features.ai(), `Model ${env.OPENAI_MODEL}. Without a key, emails use a plain template and queries use rules. Output is labeled.`],
    ["OpenStreetMap discovery", true, "Free. No key needed."],
    ["Exa web search", features.exa(), "Paid. Searches show a cost estimate and need your approval."],
    ["Email verification provider", true, "Free built-in checks always run (syntax, disposable domains, mail server). Add ZEROBOUNCE_API_KEY only if you want mailbox-level confirmation."],
    ["Gmail OAuth", features.gmail(), "Set GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET."],
    ["Microsoft 365 OAuth", features.microsoft(), "Set MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET."],
    ["Digest email (SMTP)", features.digestMail(), "Set DIGEST_SMTP_URL to email daily digests."],
  ] as const;
  return (
    <>
      <PageHeader title="Integrations" description="Keys live in your server's .env file and are never sent to the browser. Mailbox credentials are stored encrypted (AES-256-GCM)." />
      <Flash {...q} />
      <Card className="mb-6"><CardHeader title="Providers" />
        <ul className="divide-y divide-line">{providers.map(([n, on, d]) => <li key={n} className="flex items-start gap-3 px-5 py-3 text-sm"><div className="flex-1"><div className="font-medium">{n}</div><div className="text-xs text-muted">{d}</div></div><Badge tone={on ? "ok" : "neutral"}>{on ? "Configured" : "Not configured"}</Badge></li>)}</ul></Card>

      <h2 className="mb-3 text-sm font-semibold">Mailboxes</h2>
      <div className="mb-6 space-y-3">
        {accts.length === 0 && <Card><EmptyState icon={<Mail />} title="No mailbox connected" body="Connect Gmail, Microsoft 365 or SMTP to send. Or add a dry-run mailbox to rehearse a campaign without sending anything." /></Card>}
        {accts.map((a) => (
          <Card key={a.id} className="p-5">
            <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{a.email}</span><Badge tone="accent">{a.provider === "dryrun" ? "dry run" : a.provider}</Badge><Badge tone={a.status === "active" ? "ok" : "bad"}>{a.status}</Badge>{a.provider !== "dryrun" && <span className="text-xs text-muted">Last reply sync: {timeAgo(a.lastSyncAt)}</span>}</div>
            {a.provider !== "dryrun" && <DomainAuth email={a.email} />}
            {a.lastError && <div className="mt-2"><Notice tone="bad">{a.lastError}</Notice></div>}
            <form action={updateMailbox} className="mt-4 grid grid-cols-2 gap-3 md:grid-cols-4">
              <input type="hidden" name="id" value={a.id} />
              <Field label="Sender name"><Input name="displayName" defaultValue={a.displayName} /></Field>
              <Field label="Daily limit"><Input name="dailyLimit" type="number" defaultValue={a.dailyLimit} /></Field>
              <Field label="Hourly limit"><Input name="hourlyLimit" type="number" defaultValue={a.hourlyLimit} /></Field>
              <Field label="Time zone"><Input name="timezone" defaultValue={a.timezone} /></Field>
              <Field label="Office hours start"><Input name="start" type="time" defaultValue={a.officeHoursStart} /></Field>
              <Field label="Office hours end"><Input name="end" type="time" defaultValue={a.officeHoursEnd} /></Field>
              <fieldset className="col-span-2"><legend className="mb-1.5 text-[13px] font-medium">Send days</legend><div className="flex flex-wrap gap-2">{DAYS.map((d, i) => <label key={d} className="flex items-center gap-1 text-xs"><input type="checkbox" name="days" value={i} defaultChecked={a.sendDays.includes(i)} className="accent-[rgb(var(--accent))]" />{d}</label>)}</div></fieldset>
              <div className="col-span-2 flex items-end gap-2 md:col-span-4"><Submit variant="secondary" size="sm">Save</Submit>
                {a.provider !== "dryrun" && <Button formAction={syncMailboxNow} variant="ghost" size="sm">Check replies now</Button>}
                <Button formAction={deleteMailbox} variant="danger" size="sm" className="ml-auto">Remove</Button></div>
            </form>
          </Card>
        ))}
      </div>

      <div className="grid grid-cols-1 gap-6 lg:grid-cols-3 [&>*]:min-w-0">
        <Card><CardHeader title="Gmail" /><div className="space-y-3 p-5 text-sm text-muted">Sign in with Google to send and read replies.
          {features.gmail() ? <a href="/api/oauth/google/start" className="flex h-10 items-center justify-center rounded-lg bg-accent font-medium text-accent-fg">Connect Gmail</a> : <Notice tone="info">Add GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET to .env. Redirect URI: <code className="break-all text-xs">{env.APP_URL}/api/oauth/google/callback</code></Notice>}</div></Card>
        <Card><CardHeader title="Microsoft 365" /><div className="space-y-3 p-5 text-sm text-muted">Sign in with Microsoft to send and read replies.
          {features.microsoft() ? <a href="/api/oauth/microsoft/start" className="flex h-10 items-center justify-center rounded-lg bg-accent font-medium text-accent-fg">Connect Microsoft 365</a> : <Notice tone="info">Add MICROSOFT_CLIENT_ID and MICROSOFT_CLIENT_SECRET to .env. Redirect URI: <code className="break-all text-xs">{env.APP_URL}/api/oauth/microsoft/callback</code></Notice>}</div></Card>
        <Card><CardHeader title="Dry-run mailbox" description="Rehearse without sending." /><form action={addDryRunMailbox} className="space-y-3 p-5"><Field label="Address (any label)"><Input name="email" placeholder="dryrun@leadpilot.local" /></Field><Submit variant="secondary" className="w-full">Add dry-run mailbox</Submit></form></Card>
      </div>
      <Card className="mt-6"><CardHeader title="SMTP / IMAP" description="Any provider. Replies are read over IMAP when you add an IMAP host." />
        <form action={addSmtpMailbox} className="grid gap-3 p-5 md:grid-cols-3">
          <Field label="Email address"><Input name="email" type="email" required /></Field><Field label="Display name"><Input name="displayName" /></Field><Field label="Username (if different)"><Input name="user" autoComplete="off" /></Field>
          <Field label="SMTP host"><Input name="host" placeholder="smtp.example.com" required /></Field><Field label="SMTP port"><Input name="port" type="number" defaultValue={587} /></Field>
          <Field label="Password or app password"><Input name="pass" type="password" autoComplete="new-password" required /></Field>
          <Field label="IMAP host (for replies)"><Input name="imapHost" placeholder="imap.example.com" /></Field><Field label="IMAP port"><Input name="imapPort" type="number" defaultValue={993} /></Field>
          <Field label="Time zone"><Select name="timezone" defaultValue="America/New_York">{["America/New_York", "America/Chicago", "America/Denver", "America/Los_Angeles", "Europe/London", "Europe/Berlin", "Asia/Kolkata", "Asia/Singapore", "Australia/Sydney"].map((z) => <option key={z}>{z}</option>)}</Select></Field>
          <label className="flex items-center gap-2 text-sm md:col-span-2"><input type="checkbox" name="secure" className="accent-[rgb(var(--accent))]" />Use implicit TLS (port 465)</label>
          <div className="md:col-span-1"><Submit className="w-full"><Plug className="h-4 w-4" />Test and connect</Submit></div>
        </form></Card>
    </>
  );
}
