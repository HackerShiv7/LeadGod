import { and, desc, eq } from "drizzle-orm";
import Link from "next/link";
import { Compass, Sparkles } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, DemoBadge, EmptyState, Badge } from "@/components/ui/card";
import { Field, Input, Select } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany, Notice, StatusBadge } from "@/components/app/misc";
import { features } from "@/lib/core/env";
import { formatDateTime } from "@/lib/utils";
import { approveDiscovery, cancelDiscovery, quickSearch, startDiscovery } from "../actions/core";
import { AutoRefresh } from "@/components/app/auto-refresh";

export default async function Discovery({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company, ws } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const [briefs, jobs] = await Promise.all([
    db.select().from(schema.leadBriefs).where(and(eq(schema.leadBriefs.companyId, company.id), eq(schema.leadBriefs.archived, false))),
    db.select().from(schema.discoveryJobs).where(and(eq(schema.discoveryJobs.companyId, company.id), eq(schema.discoveryJobs.workspaceId, ws))).orderBy(desc(schema.discoveryJobs.createdAt)).limit(15),
  ]);
  const queries = jobs.length ? await db.select().from(schema.searchQueries).where(eq(schema.searchQueries.companyId, company.id)).orderBy(desc(schema.searchQueries.createdAt)).limit(60) : [];
  const running = jobs.some((j) => ["pending", "running"].includes(j.status));
  return (
    <>
      <PageHeader title="Lead discovery" description="Searches are planned from your company profile and briefs. Free OpenStreetMap searches run immediately; paid searches show their cost and wait for your approval." />
      {running && <AutoRefresh />}
      <Flash {...q} />
      <div className="grid gap-6 lg:grid-cols-[360px_1fr]">
        <div className="space-y-6">
        <Card className="h-fit">
          <CardHeader title="Describe who you want" description="Plain English. Place and kind of business are required; signals are optional." />
          <form action={quickSearch} className="space-y-3 p-5">
            <Input name="query" required placeholder="dental clinics in Austin, Texas without online booking" aria-label="Describe who you want to find" />
            <Submit className="w-full"><Sparkles className="h-4 w-4" />Find leads</Submit>
            <p className="text-xs text-muted">Understood instantly, no AI call. Signal words: without online booking, no contact form, hiring, running ads, no analytics, expanding.</p>
          </form>
        </Card>
        <div className="rounded-xl border border-accent/30 bg-accent/10 p-4 text-sm text-fg">
          <p>Fill in the <Link href="/app/profile" className="font-medium text-accent underline underline-offset-2">Company Profile</Link> so the AI can search broadly. Optionally add <Link href="/app/briefs" className="font-medium text-accent underline underline-offset-2">Lead Briefs</Link> to pinpoint specific kinds of leads (“Influencers on Instagram and Facebook with 10k+ followers”).</p>
          <p className="mt-2 text-xs text-muted">Searches start in your city, then widen to your state and your whole country until enough businesses are found.</p>
        </div>
        <Card className="h-fit">
          <CardHeader title="Start a search" />
          <form action={startDiscovery} className="space-y-4 p-5">
            <Field label="Brief" hint="Leave on exploration to let the AI propose new queries from your profile."><Select name="briefId" defaultValue=""><option value="">Exploration (no brief)</option>{briefs.map((b) => <option key={b.id} value={b.id}>{b.name}</option>)}</Select></Field>
            <Field label="Source"><Select name="provider" defaultValue={features.scraper() ? "overture" : "osm"}>{features.scraper() && <option value="overture">Overture Maps (free, 70M+ businesses with websites and emails)</option>}<option value="osm">OpenStreetMap (free, real)</option><option value="wikidata">Wikidata (free, real institutions)</option>{features.webSearch() && <option value="serper">Google results (city, then state, then country)</option>}<option value="exa" disabled={!features.exa()}>Exa (paid){features.exa() ? "" : ": add EXA_API_KEY"}</option><option value="demo">Demo data (fictional)</option></Select></Field>
            <Submit className="w-full"><Sparkles className="h-4 w-4" />Run discovery</Submit>
            <p className="text-xs text-muted">Query planning: {features.ai() ? "AI" : "templates (no AI key)"}. New leads are read for buying signals, matched to decision-makers and verified automatically.</p>
          </form>
        </Card>
        <Card className="h-fit">
          <CardHeader title="Data sources" description="What each one is good for." />
          <ul className="space-y-3 p-5 text-sm">
            <li><b>OpenStreetMap + live site checks</b> <Badge>free</Badge><p className="text-muted">Real local businesses. Every site is read live on each run, so signals are current. Slower: about a minute per search.</p></li>
            <li><b>Wikidata</b> <Badge>free</Badge><p className="text-muted">An open database of millions of organisations: universities, hospitals, banks, software companies, hotels. Best for larger, well-documented institutions that OpenStreetMap lacks.</p></li>
            <li><b>Exa web search</b> <Badge>paid</Badge><p className="text-muted">{features.exa() ? "Describes targets in plain language across the live web. Shows the cost and waits for your approval." : "Needs EXA_API_KEY. Finds targets by meaning across the live web; cost shown before it runs."}</p></li>
            <li><b>Demo</b> <DemoBadge /><p className="text-muted">Fictional leads for rehearsing the workflow. Never counted in analytics.</p></li>
          </ul>
        </Card>
        </div>
        <div className="space-y-4">
          {jobs.length === 0 && <Card><EmptyState icon={<Compass />} title="No discovery runs yet" body="Run your first search. Results are stored with their source and timestamp, and duplicates are removed." /></Card>}
          {jobs.map((j) => (
            <Card key={j.id} className="p-5">
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge s={j.status} /><Badge>{j.provider}</Badge>{j.provider === "demo" && <DemoBadge />}<Badge>{j.kind}</Badge>
                <span className="ml-auto text-xs text-muted">{formatDateTime(j.createdAt)}</span>
              </div>
              <div className="mt-3 text-sm">{j.status === "completed" || j.status === "failed" ? <>{j.newCount} new lead(s) from {j.resultsCount} result(s){j.actualCostCents ? ` · cost $${(j.actualCostCents / 100).toFixed(2)}` : ""}</> : j.status === "awaiting_approval" ? <>Estimated cost <b>${(j.estimatedCostCents / 100).toFixed(2)}</b>. Nothing runs until you approve.</> : "Working…"}</div>
              {j.error && <div className="mt-2"><Notice tone="bad">{j.error}</Notice></div>}
              {j.status === "awaiting_approval" && (
                <div className="mt-3 flex gap-2">
                  <form action={approveDiscovery}><input type="hidden" name="jobId" value={j.id} /><Submit size="sm">Approve and run (${(j.estimatedCostCents / 100).toFixed(2)})</Submit></form>
                  <form action={cancelDiscovery}><input type="hidden" name="jobId" value={j.id} /><Submit size="sm" variant="ghost">Cancel</Submit></form>
                </div>
              )}
              <details className="mt-3 text-xs text-muted"><summary className="cursor-pointer select-none">Queries and log</summary>
                <ul className="mt-2 space-y-1">{queries.filter((x) => x.jobId === j.id).map((x) => <li key={x.id}>• <span className="text-fg">{x.query}</span> <span>({x.generatedBy}): {x.rationale}</span></li>)}</ul>
                <pre className="mt-2 whitespace-pre-wrap rounded-lg bg-raised p-3 font-mono text-[11px]">{j.log.join("\n")}</pre></details>
            </Card>
          ))}
        </div>
      </div>
    </>
  );
}
