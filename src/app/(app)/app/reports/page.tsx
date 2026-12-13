import { and, desc, eq } from "drizzle-orm";
import { FileText } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader, EmptyState } from "@/components/ui/card";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { formatDateTime } from "@/lib/utils";
import { generateDigests } from "../actions/outreach";

const label = (k: string) => k.replace(/([A-Z])/g, " $1").replace(/^./, (c) => c.toUpperCase());
export default async function Reports({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws, companies } = await appContext();
  const q = await searchParams;
  const digests = await db.select().from(schema.dailyDigests).where(eq(schema.dailyDigests.workspaceId, ws)).orderBy(desc(schema.dailyDigests.date), desc(schema.dailyDigests.createdAt)).limit(20);
  const name = new Map(companies.map((c) => [c.id, c.name]));
  void and;
  return (
    <>
      <PageHeader title="Daily reports" description="Company Autopilot digests and a global discovery digest, built from the last 24 hours of stored events. They're generated after each Autopilot run and emailed when a digest SMTP is configured." actions={<form action={generateDigests}><Submit variant="secondary">Generate now</Submit></form>} />
      <Flash {...q} />
      {digests.length === 0 ? <Card><EmptyState icon={<FileText />} title="No digests yet" body="Generate one now, or let Autopilot create them each day." /></Card> : (
        <div className="grid gap-4 lg:grid-cols-2">{digests.map((d) => {
          const data = d.data as Record<string, unknown>;
          const errors = (data.errors as string[] | undefined) ?? [];
          return (
            <Card key={d.id}><CardHeader title={d.kind === "company" ? `Autopilot · ${name.get(d.companyId ?? "") ?? "company"}` : "Global discovery"} description={`${d.date}${d.sentAt ? ` · emailed ${formatDateTime(d.sentAt)}` : ""}`} />
              <dl className="grid grid-cols-2 gap-px bg-line">{Object.entries(data).filter(([k]) => k !== "errors").map(([k, v]) => <div key={k} className="bg-surface p-4"><dt className="text-xs text-muted">{label(k)}</dt><dd className="tnum text-xl font-semibold">{String(v)}</dd></div>)}</dl>
              {d.kind === "company" && <div className="border-t border-line p-4 text-sm">{errors.length ? <><b className="text-warn">Needs attention</b><ul className="mt-1 list-disc pl-5 text-muted">{errors.map((e, i) => <li key={i}>{e}</li>)}</ul></> : <span className="text-muted">No errors needing attention.</span>}</div>}
              {d.sendError && <div className="border-t border-line p-4 text-xs text-bad">Email failed: {d.sendError}</div>}</Card>);
        })}</div>)}
    </>
  );
}
