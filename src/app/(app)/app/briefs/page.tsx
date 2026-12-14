import { and, desc, eq } from "drizzle-orm";
import { ListChecks, Play } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Field, Input, Select, Textarea } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany, StatusBadge } from "@/components/app/misc";
import { features } from "@/lib/core/env";
import { timeAgo } from "@/lib/utils";
import { archiveBrief, createBrief, runBriefNow } from "../actions/core";

export default async function Briefs({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company, ws } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const briefs = await db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.companyId, company.id), eq(schema.leadBriefs.workspaceId, ws))).orderBy(desc(schema.leadBriefs.createdAt));
  const jobs = await db.select().from(schema.discoveryJobs).where(eq(schema.discoveryJobs.companyId, company.id)).orderBy(desc(schema.discoveryJobs.createdAt)).limit(100);
  return (
    <>
      <PageHeader title="Lead briefs" description="Describe your ideal leads in plain English. A brief waits in the queue for scheduled processing, or runs right now." />
      <Flash {...q} />
      <div className="grid gap-6 lg:grid-cols-[1fr_400px]">
        <div className="space-y-3">
          {briefs.length === 0 && <Card><EmptyState icon={<ListChecks />} title="No briefs yet" body="Try: “Find dental clinics in the United States with 5–30 employees that don't offer online appointment booking. Identify the owner or practice manager.”" /></Card>}
          {briefs.map((b) => {
            const hist = jobs.filter((j) => j.briefId === b.id).slice(0, 4);
            return (
              <Card key={b.id} className={b.archived ? "opacity-60" : ""}>
                <div className="p-5">
                  <div className="flex flex-wrap items-center gap-2"><h3 className="font-semibold">{b.name}</h3><StatusBadge s={b.status} /><span className="rounded-md border border-line px-1.5 text-[11px] text-muted">{b.executionMode === "QUEUE" ? "QUEUE" : "RUN NOW"}</span></div>
                  <p className="mt-2 text-sm text-muted">{b.description}</p>
                  <dl className="mt-3 grid grid-cols-2 gap-x-4 gap-y-1 text-xs text-muted sm:grid-cols-4">
                    <div><dt>Location</dt><dd className="text-fg">{b.targetLocation || "from profile"}</dd></div>
                    <div><dt>Industry</dt><dd className="text-fg">{b.targetIndustry || "from profile"}</dd></div>
                    <div><dt>Min fit</dt><dd className="text-fg">{b.minFitScore}/10</dd></div>
                    <div><dt>Daily target</dt><dd className="text-fg">{b.dailyLeadTarget}</dd></div>
                  </dl>
                  {hist.length > 0 && (
                    <div className="mt-4 border-t border-line pt-3"><div className="mb-1.5 text-xs font-medium text-muted">Processing history</div>
                      <ul className="space-y-1 text-xs">{hist.map((j) => <li key={j.id} className="flex items-center gap-2"><StatusBadge s={j.status} /><span className="text-muted">{j.provider} · {j.newCount} new of {j.resultsCount} · {timeAgo(j.createdAt)}</span></li>)}</ul></div>
                  )}
                  <div className="mt-4 flex flex-wrap items-center gap-2">
                    <form action={runBriefNow} className="flex items-center gap-2"><input type="hidden" name="id" value={b.id} />
                      <Select name="provider" aria-label="Provider" className="h-8 w-44 text-xs">{features.scraper() && <option value="overture">Overture Maps (free, largest)</option>}<option value="osm">OpenStreetMap (free)</option><option value="wikidata">Wikidata (free)</option>{features.exa() && <option value="exa">Exa (paid)</option>}<option value="demo">Demo data</option></Select>
                      <Submit size="sm"><Play className="h-3.5 w-3.5" />Run now</Submit></form>
                    <form action={archiveBrief} className="ml-auto"><input type="hidden" name="id" value={b.id} /><input type="hidden" name="archive" value={b.archived ? "0" : "1"} /><Submit variant="ghost" size="sm">{b.archived ? "Restore" : "Archive"}</Submit></form>
                  </div>
                </div>
              </Card>
            );
          })}
        </div>
        <Card className="h-fit">
          <CardHeader title="New brief" />
          <form action={createBrief} className="space-y-4 p-5">
            <input type="hidden" name="companyId" value={company.id} />
            <Field label="Brief name"><Input name="name" placeholder="Dental clinics without booking" /></Field>
            <Field label="Describe your ideal leads"><Textarea name="description" rows={4} required placeholder="Find dental clinics in the US with 5–30 employees that don't offer online booking. Identify the owner or practice manager." /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Location"><Input name="targetLocation" placeholder="Austin, Texas" /></Field>
              <Field label="Industry"><Input name="targetIndustry" placeholder="dental clinic" /></Field>
            </div>
            <Field label="Company size"><Input name="companySize" placeholder="5–30 employees" /></Field>
            <Field label="Lead requirements"><Textarea name="leadRequirements" rows={2} placeholder="No online booking; owner or practice manager" /></Field>
            <div className="grid grid-cols-2 gap-3">
              <Field label="Minimum fit score"><Input name="minFitScore" type="number" min={1} max={10} defaultValue={6} /></Field>
              <Field label="Daily lead target"><Input name="dailyLeadTarget" type="number" min={1} max={100} defaultValue={10} /></Field>
            </div>
            <Field label="Execution mode" hint="QUEUE waits for the worker's scheduled sweep. RUN NOW starts immediately (free OpenStreetMap search)."><Select name="executionMode" defaultValue="QUEUE"><option value="QUEUE">QUEUE: wait for scheduled processing</option><option value="RUN_NOW">RUN NOW: start discovery immediately</option></Select></Field>
            <Submit className="w-full">Create brief</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
