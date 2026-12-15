import { and, inArray, sql } from "drizzle-orm";
import { Building2, Mail, MessageCircle, Users } from "lucide-react";
import { db, schema } from "@/lib/db";
import { PREVIEW } from "@/lib/app/preview-gate";
import { AutoRefresh } from "@/components/app/auto-refresh";

/** Real totals for this search: everything found so far, including what the demo does not show. Nothing here is estimated or made up. */
export async function LiveTotals({ ws, briefIds, guest }: { ws: string; briefIds: string[]; guest: boolean }) {
  if (!briefIds.length) return null;
  const DC = schema.discoveredCompanies;
  const [co] = await db.select({
    companies: sql<number>`count(*)`,
    phones: sql<number>`coalesce(sum(case when ${DC.phone} is not null and ${DC.phone} != '' then 1 else 0 end),0)`,
    mobiles: sql<number>`coalesce(sum(case when ${DC.phone} glob '+91[6-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' or ${DC.phone} glob '[6-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9][0-9]' then 1 else 0 end),0)`,
  }).from(DC).where(inArray(DC.briefId, briefIds));
  const [pe] = await db.select({ people: sql<number>`count(*)`, emails: sql<number>`coalesce(sum(case when ${schema.contacts.email} is not null then 1 else 0 end),0)` })
    .from(schema.contacts).innerJoin(DC, sql`${DC.id} = ${schema.contacts.discoveredCompanyId}`).where(inArray(DC.briefId, briefIds));
  const [busy] = await db.select({ n: sql<number>`count(*)` }).from(schema.discoveryJobs).where(and(sql`${schema.discoveryJobs.workspaceId} = ${ws}`, inArray(schema.discoveryJobs.status, ["pending", "running"])));
  const [deep] = await db.select({ n: sql<number>`count(*)` }).from(schema.scheduledJobs).where(and(sql`${schema.scheduledJobs.workspaceId} = ${ws}`, sql`${schema.scheduledJobs.type} = 'guest.deepen'`, inArray(schema.scheduledJobs.status, ["pending", "running"])));
  const searching = Number(busy.n) + Number(deep.n) > 0;
  const tiles = [
    { label: "Companies", n: Number(co.companies), Icon: Building2 },
    { label: "People", n: Number(pe.people), Icon: Users },
    { label: "Emails", n: Number(pe.emails), Icon: Mail },
    { label: "Phone numbers", n: Number(co.phones), Icon: MessageCircle, sub: `${Number(co.mobiles)} on WhatsApp` },
  ];
  return (
    <div className="mb-5 rounded-xl border border-line bg-raised p-4">
      {searching && <AutoRefresh ms={5000} />}
      <div className="grid grid-cols-2 gap-4 md:grid-cols-4">
        {tiles.map(({ label, n, Icon, sub }) => (
          <div key={label}>
            <p className="flex items-center gap-1.5 text-xs text-muted"><Icon className="h-3.5 w-3.5" />{label}</p>
            <p className="text-2xl font-semibold tabular-nums">{n.toLocaleString("en-IN")}</p>
            {sub && <p className="text-xs text-muted">{sub}</p>}
          </div>
        ))}
      </div>
      <p className="mt-3 flex items-center gap-2 text-xs text-muted">
        {searching && <span className="h-2 w-2 animate-pulse rounded-full bg-accent" aria-hidden />}
        {searching ? "Still searching in the background. These numbers keep growing." : "Search finished for now."}
        {guest && ` The demo shows the first ${PREVIEW.total} companies. Sign up to unlock everything found.`}
      </p>
    </div>
  );
}
