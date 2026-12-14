import Link from "next/link";
import { notFound } from "next/navigation";
import { and, asc, eq } from "drizzle-orm";
import { AlertTriangle, Pause, Play, Rocket, Send } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { gateForLead } from "@/lib/campaigns/service";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, DemoBadge, Badge } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Button } from "@/components/ui/button";
import { Submit } from "@/components/app/submit";
import { maskEmail, maskText, tierOf } from "@/lib/app/preview-gate";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, FitScore, Notice, StatusBadge } from "@/components/app/misc";
import { formatDateTime } from "@/lib/utils";
import { createAndStartCampaign, deleteCampaign, pauseResumeCampaign, regenerate, removeCampaignLead, saveCampaignSettings, saveSequenceStep, submitCampaign } from "../../actions/outreach";

export default async function CampaignReview({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Flashable> }) {
  const { ws, session } = await appContext();
  const guest = session.user.isGuest;
  const { id } = await params;
  const q = await searchParams;
  const [c] = await db.select().from(schema.campaigns).where(and(eq(schema.campaigns.id, id), eq(schema.campaigns.workspaceId, ws)));
  if (!c) notFound();
  const [accounts, leads, [profile]] = await Promise.all([
    db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.workspaceId, ws)),
    db.select({ cl: schema.campaignLeads, contact: schema.contacts, lead: schema.discoveredCompanies }).from(schema.campaignLeads).innerJoin(schema.contacts, eq(schema.contacts.id, schema.campaignLeads.contactId)).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId)).where(eq(schema.campaignLeads.campaignId, id)).orderBy(asc(schema.campaignLeads.createdAt)),
    db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, c.companyId)),
  ]);
  const acct = accounts.find((a) => a.id === c.emailAccountId);
  const editable = ["draft", "pending_approval", "paused"].includes(c.status);
  const startable = ["draft", "pending_approval", "paused"].includes(c.status) && leads.length > 0;
  const checks = await Promise.all(leads.map((l) => gateForLead(ws, l.cl.id, { campaign: "approved", lead: "approved" })));
  const ready = checks.filter((g) => g.ok).length;
  const signalsBy = new Map<string, { name: string; evidence: string }[]>();
  for (const l of leads) signalsBy.set(l.lead.id, await db.select({ name: schema.buyingSignals.name, evidence: schema.buyingSignals.evidence }).from(schema.buyingSignals).where(eq(schema.buyingSignals.discoveredCompanyId, l.lead.id)));
  const seqs = leads.length ? await db.select().from(schema.emailSequences).where(eq(schema.emailSequences.workspaceId, ws)) : [];
  const back = `/app/campaigns/${id}`;

  return (
    <>
      <PageHeader title={c.name} description="Review every lead and every email before anything is sent." actions={<><StatusBadge s={c.status} />
        {c.status === "active" && <form action={pauseResumeCampaign}><input type="hidden" name="id" value={id} /><input type="hidden" name="pause" value="1" /><Submit variant="secondary" size="sm"><Pause className="h-3.5 w-3.5" />Pause</Submit></form>}
        {c.status === "paused" && <form action={pauseResumeCampaign}><input type="hidden" name="id" value={id} /><input type="hidden" name="pause" value="0" /><Submit variant="secondary" size="sm"><Play className="h-3.5 w-3.5" />Resume</Submit></form>}</>} />
      <Flash {...q} />
      <div className="grid gap-6 xl:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          {leads.length === 0 && <Card><CardBody className="text-sm text-muted">No leads yet. Open a lead with a verified email and choose “Add to draft campaign”. <Link href="/app/leads" className="text-accent underline">Go to leads</Link></CardBody></Card>}
          {leads.map(({ cl, contact, lead }, i) => {
            const g = checks[i];
            const mySeqs = seqs.filter((s) => s.campaignLeadId === cl.id).sort((a, b) => a.step - b.step);
            return (
              <Card key={cl.id}>
                <div className="flex flex-wrap items-start gap-3 border-b border-line p-5">
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2"><Link href={`/app/leads/${lead.id}`} className="font-semibold hover:text-accent">{lead.name}</Link>{lead.isDemo && <DemoBadge />}<StatusBadge s={cl.status} />{cl.addedBy === "autopilot" && <Badge tone="accent">Autopilot</Badge>}</div>
                    <div className="mt-1 text-sm text-muted">{guest && tierOf(i) !== "open" ? maskText(contact.fullName) : contact.fullName}, {contact.title || "title n/a"} · <span className="font-mono text-xs">{guest && tierOf(i) !== "open" ? maskEmail(contact.email) : contact.email}</span></div>
                    <div className="mt-2 flex flex-wrap items-center gap-2"><EmailStatus s={contact.emailStatus} /><FitScore score={contact.fitScore} /><span className="text-xs text-muted">Company fit {lead.fitScore ?? "n/a"}/10</span></div>
                  </div>
                  {editable && <form action={removeCampaignLead}><input type="hidden" name="id" value={cl.id} /><input type="hidden" name="back" value={back} /><Submit variant="ghost" size="sm">Remove</Submit></form>}
                </div>
                {(signalsBy.get(lead.id)?.length ?? 0) > 0 && <div className="border-b border-line px-5 py-3 text-xs text-muted"><b className="font-medium text-fg">Signals used:</b> {signalsBy.get(lead.id)!.map((s) => s.name).join(" · ")}</div>}
                {!g.ok && <div className="border-b border-line p-4"><Notice tone="warn"><div className="flex gap-2"><AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" /><div><b>Not ready to send:</b><ul className="mt-1 list-disc pl-4">{g.reasons.map((r) => <li key={r}>{r}</li>)}</ul></div></div></Notice></div>}
                <div className="divide-y divide-line">
                  {mySeqs.map((s) => (
                    <form key={s.id} action={saveSequenceStep} className="space-y-3 p-5">
                      <input type="hidden" name="id" value={s.id} /><input type="hidden" name="back" value={back} />
                      <div className="flex items-center gap-2 text-xs text-muted"><b className="text-fg">{s.step === 0 ? "Initial email" : `Follow-up ${s.step}`}</b><span>{s.step === 0 ? "sent first" : `sent ${s.delayDays} day(s) after the previous step`}</span><span className="ml-auto">{s.generatedBy === "ai" ? `AI${s.model ? ` · ${s.model}` : ""}` : s.generatedBy === "user" ? "Edited by you" : "Template (no AI key)"}</span></div>
                      <Input name="subject" defaultValue={s.subject} aria-label="Subject" readOnly={!editable} />
                      <Textarea name="body" defaultValue={s.body} rows={7} aria-label="Email body" readOnly={!editable} className="font-[450]" />
                      {editable && <div className="flex items-center gap-3">{s.step > 0 && <label className="flex items-center gap-2 text-xs text-muted">Delay (days)<Input name="delayDays" type="number" min={0} max={30} defaultValue={s.delayDays} className="h-8 w-16" /></label>}<Submit size="sm" variant="secondary" className="ml-auto">Save</Submit></div>}
                    </form>
                  ))}
                </div>
                {editable && <div className="border-t border-line p-4"><form action={regenerate}><input type="hidden" name="id" value={cl.id} /><input type="hidden" name="back" value={back} /><Submit variant="ghost" size="sm">Regenerate sequence{profile ? "" : ""}</Submit></form></div>}
              </Card>
            );
          })}
        </div>

        <div className="space-y-6 xl:sticky xl:top-20 xl:self-start">
          <Card>
            <CardHeader title="Sending settings" />
            <form action={saveCampaignSettings} className="space-y-3 p-5">
              <input type="hidden" name="id" value={id} />
              <Field label="Name"><Input name="name" defaultValue={c.name} disabled={!editable} /></Field>
              <Field label="Sending mailbox"><Select name="emailAccountId" defaultValue={c.emailAccountId ?? ""} disabled={!editable}><option value="">Choose a mailbox</option>{accounts.map((a) => <option key={a.id} value={a.id}>{a.email} ({a.provider === "dryrun" ? "dry run" : a.provider})</option>)}</Select></Field>
              <div className="grid grid-cols-3 gap-2">
                <Field label="Daily limit"><Input name="dailyLimit" type="number" defaultValue={c.dailyLimit} disabled={!editable} /></Field>
                <Field label="Follow-up 1 (days)"><Input name="delay1" type="number" defaultValue={c.followUpDelays[1] ?? 3} disabled={!editable} /></Field>
                <Field label="Follow-up 2 (days)"><Input name="delay2" type="number" defaultValue={c.followUpDelays[2] ?? 5} disabled={!editable} /></Field>
              </div>
              <Field label="Tone"><Input name="tone" defaultValue={c.tone} disabled={!editable} /></Field>
              <Field label="Call to action"><Input name="cta" defaultValue={c.cta} disabled={!editable} /></Field>
              <label className="flex items-start gap-2 text-xs text-muted"><input type="checkbox" name="allowRisky" defaultChecked={c.allowRisky} disabled={!editable} className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" />Also send to unconfirmed addresses (RISKY or GUESS: working mail server, mailbox not confirmed). Some may bounce.</label>
              {editable && <Submit variant="secondary" className="w-full">Save settings</Submit>}
            </form>
            <div className="border-t border-line p-5 text-xs text-muted">{acct ? <>Window: {acct.officeHoursStart}–{acct.officeHoursEnd} {acct.timezone}. Mailbox limits: {acct.dailyLimit}/day, {acct.hourlyLimit}/hour.{acct.provider === "dryrun" && <> <Badge tone="warn">Dry run: nothing is delivered</Badge></>}</> : "Choose a mailbox to see send limits."}</div>
          </Card>

          <Card>
            <CardHeader title="Approval" description={`${ready} of ${leads.length} lead(s) pass every send check.`} />
            <CardBody className="space-y-4">
              <ul className="space-y-1.5 text-xs text-muted">
                <li>Follow-ups: step 2 after {c.followUpDelays[1] ?? 3} day(s), step 3 after {c.followUpDelays[2] ?? 5} more.</li>
                <li>Every email gets your postal address and a one-click unsubscribe link.</li>
                <li>Suppressed and unsubscribed contacts are never emailed.</li>
                {!profile?.postalAddress && <li className="text-warn">Add your postal address in <Link className="underline" href="/app/profile">Company profile</Link>.</li>}
              </ul>
              {c.status === "draft" && leads.length > 0 && <form action={submitCampaign}><input type="hidden" name="id" value={id} /><Submit variant="secondary" className="w-full">Submit for approval</Submit></form>}
              {startable && (
                <form action={createAndStartCampaign} className="space-y-3">
                  <input type="hidden" name="id" value={id} />
                  <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="confirm" value="yes" className="mt-0.5 h-4 w-4 accent-[rgb(var(--accent))]" required />I reviewed these emails and approve sending them{acct?.provider === "dryrun" ? " (dry run)" : ""}.</label>
                  <Submit size="lg" className="w-full" disabled={ready === 0}><Rocket className="h-4 w-4" />Create and Start Campaign</Submit>
                  {ready === 0 && <p className="text-xs text-warn">Fix the issues above first. No lead is ready to send.</p>}
                </form>
              )}
              {c.status === "active" && <Notice tone="ok"><Send className="mr-1 inline h-3.5 w-3.5" />Active since {formatDateTime(c.startedAt)}. Sending within limits and office hours.</Notice>}
              {c.status !== "active" && <form action={deleteCampaign}><input type="hidden" name="id" value={id} /><Button variant="ghost" size="sm" className="text-bad">Delete campaign</Button></form>}
            </CardBody>
          </Card>
        </div>
      </div>
    </>
  );
}
