import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { openLeadIds } from "@/lib/app/preview-rank";
import { and, eq } from "drizzle-orm";
import { ExternalLink, RefreshCw } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardBody, CardHeader, DemoBadge, Badge } from "@/components/ui/card";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { EmailStatus, FitScore, Notice, StatusBadge } from "@/components/app/misc";
import { formatDateTime } from "@/lib/utils";
import { analyzeLead } from "../../actions/core";
import { addToCampaign } from "../../actions/outreach";

export default async function LeadDetail({ params, searchParams }: { params: Promise<{ id: string }>; searchParams: Promise<Flashable> }) {
  const { ws, session, company } = await appContext();
  const { id } = await params;
  const q = await searchParams;
  const [lead] = await db.select().from(schema.discoveredCompanies).where(and(eq(schema.discoveredCompanies.id, id), eq(schema.discoveredCompanies.workspaceId, ws)));
  if (!lead) notFound();
  // A guest preview opens only the first few leads in full; the rest need an account.
  if (session.user.isGuest && company && !(await openLeadIds(ws, company.id)).has(id)) redirect("/sign-up?claim=1");
  const [signals, contacts] = await Promise.all([
    db.select().from(schema.buyingSignals).where(eq(schema.buyingSignals.discoveredCompanyId, id)),
    db.select().from(schema.contacts).where(eq(schema.contacts.discoveredCompanyId, id)),
  ]);
  return (
    <>
      <PageHeader title={lead.name} description={[lead.domain, [lead.city, lead.region, lead.country].filter(Boolean).join(", ")].filter(Boolean).join(" · ")}
        actions={<><StatusBadge s={lead.status} />{lead.isDemo && <DemoBadge />}{lead.website && !lead.isDemo && <a href={lead.website} target="_blank" rel="noopener noreferrer" className="inline-flex h-9 items-center gap-1.5 rounded-lg border border-line px-3 text-sm text-muted hover:text-fg">Website <ExternalLink className="h-3.5 w-3.5" /></a>}
          <form action={analyzeLead}><input type="hidden" name="id" value={id} /><Submit variant="secondary" size="sm"><RefreshCw className="h-3.5 w-3.5" />Re-analyse</Submit></form></>} />
      <Flash {...q} />
      {lead.lastError && <div className="mb-4"><Notice tone="warn">Analysis note: {lead.lastError}</Notice></div>}
      <div className="grid gap-6 lg:grid-cols-[1.2fr_1fr]">
        <div className="space-y-6">
          <Card><CardHeader title="Fit" /><CardBody><div className="flex items-center gap-4"><span className="tnum text-3xl font-semibold">{lead.fitScore ?? "n/a"}<span className="text-base text-muted">/10</span></span><FitScore score={lead.fitScore} /></div><p className="mt-3 text-sm text-muted">{lead.fitReasoning ?? "Not analysed yet."}</p></CardBody></Card>
          <Card>
            <CardHeader title="Buying signals" description="Each one links to where it was seen. Absence signals mean “not found on the pages checked”." />
            {signals.length === 0 ? <CardBody className="text-sm text-muted">No signals detected{lead.status === "new" ? " yet. This lead hasn't been analysed." : "."}</CardBody> : (
              <ul className="divide-y divide-line">{signals.map((s) => (
                <li key={s.id} className="p-5 text-sm">
                  <div className="flex flex-wrap items-center gap-2"><span className="font-medium">{s.name}</span><Badge tone={s.confidence >= 0.75 ? "ok" : "warn"}>{Math.round(s.confidence * 100)}% confidence</Badge><span className="ml-auto text-xs text-muted">{formatDateTime(s.detectedAt)}</span></div>
                  <p className="mt-2 text-muted"><b className="font-medium text-fg">Evidence:</b> {s.evidence}</p>
                  <p className="mt-1 text-muted"><b className="font-medium text-fg">Why it matters:</b> {s.whyItMatters}</p>
                  <p className="mt-1 text-xs text-muted">Source: {s.sourceUrl.startsWith("http") && !lead.isDemo ? <a className="text-accent hover:underline" href={s.sourceUrl} target="_blank" rel="noopener noreferrer">{s.sourceUrl}</a> : s.sourceUrl}</p>
                </li>))}</ul>)}
          </Card>
        </div>
        <div className="space-y-6">
          <Card>
            <CardHeader title="Decision-makers" description="Maximum two per company." />
            {contacts.length === 0 ? <CardBody className="text-sm text-muted">No named decision-maker found on the public pages checked. Nothing was guessed.</CardBody> : (
              <ul className="divide-y divide-line">{contacts.map((c) => (
                <li key={c.id} className="space-y-2 p-5 text-sm">
                  <div className="flex items-start justify-between gap-2"><div><div className="font-medium">{c.fullName} {c.isDemo && <DemoBadge />}</div><div className="text-xs text-muted">{c.title || "title not stated"}</div></div><FitScore score={c.fitScore} /></div>
                  {c.bio && <p className="text-muted">{c.bio}</p>}
                  <p className="text-xs text-muted">Source: {c.contactSource} · confidence {Math.round(c.confidence * 100)}%</p>
                  {c.fitReasoning && <p className="text-xs text-muted">{c.fitReasoning}</p>}
                  <div className="flex flex-wrap items-center gap-2 pt-1"><span className="font-mono text-xs">{c.email ?? "no email"}</span><EmailStatus s={c.emailStatus} />
                    {c.emailStatus === "VERIFIED" && <form action={addToCampaign} className="ml-auto"><input type="hidden" name="contactId" value={c.id} /><input type="hidden" name="back" value={`/app/leads/${id}`} /><Submit size="sm">Add to draft campaign</Submit></form>}</div>
                  {c.emailStatus !== "VERIFIED" && c.email && <p className="text-xs text-warn">Only verified addresses can be sent to. <Link href="/app/verification" className="underline">See verification</Link>.</p>}
                </li>))}</ul>)}
          </Card>
          <Card><CardHeader title="Provenance" /><CardBody className="space-y-1 text-xs text-muted">
            <div>Source: <span className="text-fg">{lead.source}</span> ({lead.sourceRef})</div>
            {lead.sourceUrl && !lead.isDemo && <div>Listing: <a className="text-accent hover:underline" href={lead.sourceUrl} target="_blank" rel="noopener noreferrer">{lead.sourceUrl}</a></div>}
            <div>First discovered: {formatDateTime(lead.firstDiscoveredAt)}</div><div>Analysed: {formatDateTime(lead.analyzedAt)}</div></CardBody></Card>
        </div>
      </div>
    </>
  );
}
