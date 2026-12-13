import { and, desc, eq, inArray } from "drizzle-orm";
import { CheckCircle2, Circle, Loader2, MapPin, MinusCircle, XCircle } from "lucide-react";
import { db, schema } from "@/lib/db";
import type { AgentStep } from "@/lib/db/schema";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, NoCompany } from "@/components/app/misc";
import { AutoRefresh } from "@/components/app/auto-refresh";
import { runPipeline } from "../actions/pipeline";
import { STEP_DEFS, type SegmentResult } from "@/lib/research/agents";
import { cn } from "@/lib/utils";

const BY: Record<string, string> = { ai: "AI", heuristic: "Template (no AI key)", "public-web": "Public web", demo: "Demo" };
const LINK: Partial<Record<AgentStep["key"], [string, string]>> = {
  read_site: ["/app/profile", "Edit profile"], segments: ["/app/briefs", "See briefs"], prospects: ["/app/leads", "Open leads"], people: ["/app/people", "Open people"], emails: ["/app/campaigns", "Review campaigns"], demos: ["/app/integrations", "Mailboxes"],
};

const Icon = ({ s }: { s: AgentStep["status"] }) =>
  s === "done" ? <CheckCircle2 className="h-5 w-5 text-ok" /> : s === "running" ? <Loader2 className="h-5 w-5 animate-spin text-accent" /> :
  s === "failed" ? <XCircle className="h-5 w-5 text-bad" /> : s === "skipped" ? <MinusCircle className="h-5 w-5 text-muted" /> : <Circle className="h-5 w-5 text-muted/50" />;

export default async function PipelinePage({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const [last] = await db.select().from(schema.agentRuns).where(eq(schema.agentRuns.companyId, company.id)).orderBy(desc(schema.agentRuns.createdAt)).limit(1);
  const [profile] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, company.id));
  const running = last?.status === "running" && Date.now() - last.createdAt.getTime() < 15 * 60_000;
  const steps: AgentStep[] = last?.steps.length ? last.steps : STEP_DEFS.map((s) => ({ ...s, status: "pending", detail: "" }));
  const step = (k: AgentStep["key"]) => steps.find((s) => s.key === k);
  const segs = ((step("emails")?.data?.segments ?? step("prospects")?.data?.segments ?? []) as SegmentResult[]);
  const campaignIds = segs.map((s) => s.campaignId).filter((x): x is string => !!x);

  // Drafted emails, shown like a mail client: who it goes to, subject and body.
  const CL = schema.campaignLeads;
  const drafts = campaignIds.length ? await db.select({ cl: CL, c: schema.contacts, l: schema.discoveredCompanies }).from(CL)
    .innerJoin(schema.contacts, eq(schema.contacts.id, CL.contactId)).innerJoin(schema.discoveredCompanies, eq(schema.discoveredCompanies.id, schema.contacts.discoveredCompanyId))
    .where(inArray(CL.campaignId, campaignIds)).limit(8) : [];
  const seqs = drafts.length ? await db.select().from(schema.emailSequences).where(and(inArray(schema.emailSequences.campaignLeadId, drafts.map((d) => d.cl.id)), eq(schema.emailSequences.step, 0))) : [];
  const seqOf = new Map(seqs.map((s) => [s.campaignLeadId, s]));
  const keywords = step("read_site")?.chips?.length ? step("read_site")!.chips! : profile?.keywords ?? [];
  const place = profile?.targetRegions[0];

  return (
    <>
      <PageHeader title="Agent pipeline" description="Paste a URL and everything runs on its own: research, competitors, campaigns, customers, decision makers and emails. Drafts only: nothing is sent without your click." />
      <Flash {...q} />
      {running && <AutoRefresh ms={3000} />}

      <Card className="mb-6 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3">
          <div className="min-w-0">
            <div className="text-lg font-semibold">{company.name}</div>
            <div className="text-sm text-muted">{company.website.replace(/^https?:\/\//, "")}</div>
          </div>
          {place && <span className="inline-flex items-center gap-1.5 rounded-full border border-line px-3 py-1 text-xs text-muted"><MapPin className="h-3.5 w-3.5" />{place}</span>}
        </div>
        {profile?.description && <p className="mt-3 max-w-3xl text-sm text-muted">{profile.description}</p>}
        {keywords.length > 0 && <div className="mt-3 flex flex-wrap gap-2" aria-label="Keywords">{keywords.map((k) => <span key={k} className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{k}</span>)}</div>}
      </Card>

      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-6">
          <Card>
            <CardHeader title="Pipeline" description={last ? (running ? "Running now" : last.status === "done" ? "Finished" : "Stopped early") : "Starting…"} />
            <ol className="divide-y divide-line">
              {steps.map((s, i) => (
                <li key={s.key} className={cn("flex gap-4 p-5", s.status === "pending" && "opacity-60")}>
                  <Icon s={s.status} />
                  <div className="min-w-0 flex-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="grid h-5 w-5 place-items-center rounded-full bg-raised text-[11px] font-semibold text-muted">{i + 1}</span>
                      <h3 className="font-medium">{s.label}</h3>
                      {s.by && <Badge>{BY[s.by] ?? s.by}</Badge>}
                    </div>
                    {s.detail && <p className="mt-1.5 break-words text-sm text-muted">{s.detail}</p>}
                    {s.chips && s.chips.length > 0 && s.key !== "read_site" && <div className="mt-2 flex flex-wrap gap-2">{s.chips.map((c) => <span key={c} className="rounded-full bg-accent/15 px-2.5 py-1 text-xs text-accent">{c}</span>)}</div>}
                    {s.items && s.items.length > 0 && <ul className="mt-2 space-y-1 text-sm text-muted">{s.items.map((it) => <li key={it} className="break-words">· {it}</li>)}</ul>}
                    {s.status === "done" && LINK[s.key] && <a href={LINK[s.key]![0]} className="mt-2 inline-block text-sm text-accent hover:underline">{LINK[s.key]![1]} →</a>}
                  </div>
                </li>
              ))}
            </ol>
          </Card>

          {drafts.length > 0 && (
            <Card>
              <CardHeader title="Emails ready for review" description="Click a name to read the draft. Nothing is sent until you start the campaign." />
              <div className="divide-y divide-line">
                {drafts.map(({ cl, c, l }) => {
                  const m = seqOf.get(cl.id);
                  return (
                    <details key={cl.id} className="group p-4">
                      <summary className="flex cursor-pointer list-none flex-wrap items-center gap-2 text-sm">
                        <span className="font-medium">{c.fullName}</span><span className="text-muted">{c.title ? `${c.title}, ` : ""}{l.name}</span><span className="ml-auto"><EmailStatus s={c.emailStatus} /></span>
                      </summary>
                      {m && <div className="mt-3 rounded-lg border border-line bg-raised/40 p-4 text-sm">
                        <div className="text-muted">To: {c.email} · Subject: <span className="text-fg">{m.subject}</span></div>
                        <pre className="mt-3 whitespace-pre-wrap break-words font-sans leading-relaxed">{m.body}</pre>
                      </div>}
                    </details>
                  );
                })}
              </div>
            </Card>
          )}
        </div>

        <div className="space-y-6">
          {segs.length > 0 && (
            <Card>
              <CardHeader title="Campaigns" description="One per customer segment." />
              <ul className="divide-y divide-line">
                {segs.map((x) => (
                  <li key={x.briefId} className="flex items-center justify-between gap-3 p-4 text-sm">
                    <div className="min-w-0"><div className="truncate font-medium">{x.name}</div><div className="text-xs text-muted">{x.found} found · {x.qualified} qualified{x.drafted ? ` · ${x.drafted} drafted` : ""}</div></div>
                    {x.campaignId && <a href={`/app/campaigns/${x.campaignId}`} className="shrink-0 text-accent hover:underline">Review</a>}
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card>
            <details open={!last || last.status === "failed" || steps.some((s) => s.status === "skipped")}>
              <summary className="cursor-pointer list-none p-5 text-sm font-semibold">Adjust and re-run <span className="font-normal text-muted">(optional)</span></summary>
              <form action={runPipeline} className="space-y-4 border-t border-line p-5">
                <p className="text-xs text-muted">Everything is inferred from your website. Only fill these in to override it. Your profile edits are never overwritten.</p>
                <Field label="Where do you sell?" hint="Used when your site shows no address."><Input name="location" defaultValue={last?.input.location ?? ""} placeholder={place ?? "Austin, Texas"} /></Field>
                <Field label="Target a specific business type"><Input name="industry" defaultValue={last?.input.industry ?? ""} placeholder="dental clinic" /></Field>
                <Field label="Demo booking link"><Input name="bookingUrl" defaultValue={last?.input.bookingUrl ?? profile?.bookingUrl ?? ""} placeholder="cal.com/you/demo" /></Field>
                <Submit className="w-full" disabled={running}>{running ? "Agents are running…" : "Run the agents again"}</Submit>
              </form>
            </details>
          </Card>
        </div>
      </div>
    </>
  );
}
