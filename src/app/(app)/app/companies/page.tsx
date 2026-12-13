import { eq, sql } from "drizzle-orm";
import { Building2, Plus } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, Badge, EmptyState } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Button } from "@/components/ui/button";
import { Flash, type Flashable } from "@/components/app/flash";
import { createCompany, deleteCompany, toggleSystem, updateCompany } from "../actions/core";

export default async function Companies({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws, companies, company } = await appContext();
  const q = await searchParams;
  const leadCounts = new Map((await db.select({ id: schema.discoveredCompanies.companyId, n: sql<number>`count(*)` }).from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.workspaceId, ws)).groupBy(schema.discoveredCompanies.companyId)).map((r) => [r.id, Number(r.n)]));
  return (
    <>
      <PageHeader title="Companies" description="Each company you sell for has its own profile, briefs, leads, campaigns and Autopilot. Use the switcher in the top bar to change the active one." />
      <Flash {...q} />
      <div className="grid gap-6 lg:grid-cols-[1fr_340px]">
        <div className="space-y-3">
          {companies.length === 0 && <Card><EmptyState icon={<Building2 />} title="No companies yet" body="Add the business you sell for. LeadGod uses its profile to find and write to the right prospects." /></Card>}
          {companies.map((c) => (
            <Card key={c.id} className="p-5">
              <form action={updateCompany} className="grid gap-3 sm:grid-cols-[1fr_1fr_auto] sm:items-end">
                <input type="hidden" name="id" value={c.id} />
                <Field label="Name"><Input name="name" defaultValue={c.name} required /></Field>
                <Field label="Website"><Input name="website" defaultValue={c.website} required /></Field>
                <Submit variant="secondary">Save</Submit>
              </form>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-line pt-4 text-sm">
                {c.id === company?.id && <Badge tone="accent">Active</Badge>}
                <Badge tone={c.systemEnabled ? "ok" : "warn"}>{c.systemEnabled ? "Master switch on" : "Paused"}</Badge>
                <span className="text-muted">{leadCounts.get(c.id) ?? 0} leads</span>
                <form action={toggleSystem} className="ml-auto"><input type="hidden" name="id" value={c.id} /><input type="hidden" name="on" value={c.systemEnabled ? "0" : "1"} />
                  <Button variant="ghost" size="sm">{c.systemEnabled ? "Pause everything" : "Resume"}</Button></form>
                <form action={deleteCompany} className="flex items-center gap-2"><input type="hidden" name="id" value={c.id} />
                  <Input name="confirm" placeholder="Type DELETE" aria-label={`Type DELETE to delete ${c.name}`} className="h-8 w-28 text-xs" />
                  <Button variant="danger" size="sm">Delete</Button></form>
              </div>
            </Card>
          ))}
        </div>
        <Card className="h-fit">
          <CardHeader title="Add a company" />
          <form action={createCompany} className="space-y-4 p-5">
            <Field label="Company name"><Input name="name" required /></Field>
            <Field label="Website" hint="Used in emails and to read context."><Input name="website" placeholder="example.com" required /></Field>
            <Submit className="w-full"><Plus className="h-4 w-4" />Add company</Submit>
          </form>
        </Card>
      </div>
    </>
  );
}
