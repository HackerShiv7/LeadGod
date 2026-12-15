import { desc, eq, and, inArray } from "drizzle-orm";
import { Play } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany, Notice } from "@/components/app/misc";
import { formatDateTime, timeAgo } from "@/lib/utils";
import { runAutopilotNow, saveAutopilot } from "../actions/outreach";

const Toggle = ({ name, label, hint, on }: { name: string; label: string; hint?: string; on: boolean }) => (
  <label className="flex items-start justify-between gap-4 py-3"><span><span className="block text-sm font-medium">{label}</span>{hint && <span className="block text-xs text-muted">{hint}</span>}</span>
    <input type="checkbox" role="switch" name={name} defaultChecked={on} className="mt-1 h-5 w-9 cursor-pointer appearance-none rounded-full bg-line transition checked:bg-accent relative before:absolute before:left-0.5 before:top-0.5 before:h-4 before:w-4 before:rounded-full before:bg-white before:transition checked:before:translate-x-4" /></label>
);

export default async function Autopilot({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company, ws } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const [s] = await db.select().from(schema.autopilotSettings).where(eq(schema.autopilotSettings.companyId, company.id));
  const camps = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.companyId, company.id), inArray(schema.campaigns.status, ["draft", "pending_approval", "approved", "active", "scheduled"])));
  const log = await db.select().from(schema.auditLogs).where(and(eq(schema.auditLogs.workspaceId, ws), eq(schema.auditLogs.actorType, "autopilot"))).orderBy(desc(schema.auditLogs.createdAt)).limit(40);
  return (
    <>
      <PageHeader title="Autopilot" description={`Runs daily for ${company.name}: discovers, qualifies and prepares leads inside the limits you set. It never starts a campaign by itself.`}
        actions={<form action={runAutopilotNow}><Submit variant="secondary"><Play className="h-4 w-4" />Run now</Submit></form>} />
      <Flash {...q} />
      {!company.systemEnabled && <div className="mb-5"><Notice tone="warn">The company master switch is off, so Autopilot will skip every run. Turn it on in Companies.</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[420px_1fr]">
        <Card className="h-fit">
          <CardHeader title="Settings" description={s.lastRunAt ? `Last run ${timeAgo(s.lastRunAt)}` : "Has not run yet"} />
          <form action={saveAutopilot} className="space-y-2 p-5">
            <div className="divide-y divide-line">
              <Toggle name="enabled" label="Autopilot enabled" hint="Needs the worker running (npm run worker)." on={s.enabled} />
              <Toggle name="discoveryEnabled" label="Run discovery" hint="Free OpenStreetMap only. Uses a queued brief, otherwise exploration mode." on={s.discoveryEnabled} />
              <Toggle name="freshCopy" label="Fresh-copy regeneration" hint="Rewrites unsent sequences from the latest lead data before they can send." on={s.freshCopy} />
              <Toggle name="manualApproval" label="Manual approval mode" hint="On: leads wait for your approval. Off: leads joining an already-started campaign can send once they pass every check." on={s.manualApproval} />
            </div>
            <div className="grid grid-cols-2 gap-3 pt-3">
              <Field label="Run at (hour)"><Input name="runHour" type="number" min={0} max={23} defaultValue={s.runHour} /></Field>
              <Field label="Time zone"><Input name="timezone" defaultValue={s.timezone} /></Field>
              <Field label="Companies per day (100 included; more needs prepaid balance)"><Input name="dailyLeadLimit" type="number" min={1} defaultValue={s.dailyLeadLimit} /></Field>
              <Field label="Minimum fit score"><Input name="minFitScore" type="number" min={1} max={10} defaultValue={s.minFitScore} /></Field>
            </div>
            <Field label="Target campaigns" hint="Hold Ctrl/Cmd to pick several. Empty = a draft “Autopilot drafts” campaign."><Select name="targetCampaignIds" multiple defaultValue={s.targetCampaignIds} className="h-24">{camps.map((c) => <option key={c.id} value={c.id}>{c.name} ({c.status})</option>)}</Select></Field>
            <Field label="Daily digest email" hint="Needs DIGEST_SMTP_URL in .env."><Input name="digestEmail" type="email" defaultValue={s.digestEmail} /></Field>
            <Submit className="w-full">Save settings</Submit>
          </form>
        </Card>
        <Card>
          <CardHeader title="Audit log" description="Every Autopilot action, newest first." />
          {log.length === 0 ? <div className="p-6 text-sm text-muted">No Autopilot actions yet.</div> : (
            <ul className="divide-y divide-line">{log.map((l) => <li key={l.id} className="flex flex-wrap items-center gap-2 px-5 py-3 text-sm"><Badge>{l.action}</Badge><span className="truncate text-xs text-muted">{Object.keys(l.meta).length ? JSON.stringify(l.meta).slice(0, 120) : ""}</span><span className="ml-auto text-xs text-muted">{formatDateTime(l.createdAt)}</span></li>)}</ul>)}
        </Card>
      </div>
    </>
  );
}
