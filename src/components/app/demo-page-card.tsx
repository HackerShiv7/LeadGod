import { desc, eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { demoUrl } from "@/lib/demo/page";
import { saveDemoPage } from "@/app/(app)/app/actions/demo";

/** Edit the public demo page and see who asked for a demo. */
export async function DemoPageCard({ companyId }: { companyId: string }) {
  const [page] = await db.select().from(schema.demoPages).where(eq(schema.demoPages.companyId, companyId));
  if (!page) return null;
  const reqs = await db.select().from(schema.demoRequests).where(eq(schema.demoRequests.demoPageId, page.id)).orderBy(desc(schema.demoRequests.createdAt)).limit(20);
  const url = demoUrl(page.slug);
  return (
    <Card className="mt-6">
      <CardHeader title="Your demo page" description="Public page built from your profile. Share the link in emails and WhatsApp." />
      <form action={saveDemoPage} className="grid gap-4 p-5 md:grid-cols-2">
        <input type="hidden" name="id" value={page.id} />
        <p className="md:col-span-2 text-sm">Live at <a className="text-accent underline" href={url} target="_blank" rel="noopener noreferrer">{url}</a></p>
        <Field label="Headline" className="md:col-span-2"><Input name="headline" defaultValue={page.headline} maxLength={140} required /></Field>
        <Field label="Short description" className="md:col-span-2"><Textarea name="summary" defaultValue={page.summary} rows={3} maxLength={800} /></Field>
        <Field label="Highlights" hint="One per line." className="md:col-span-2"><Textarea name="bullets" defaultValue={page.bullets.join("\n")} rows={4} /></Field>
        <Field label="Contact name"><Input name="contactName" defaultValue={page.contactName} /></Field>
        <Field label="Contact email"><Input name="contactEmail" type="email" defaultValue={page.contactEmail} /></Field>
        <Field label="Contact phone" hint="Shown on the page. Add it so visitors can call."><Input name="contactPhone" defaultValue={page.contactPhone} placeholder="+91 98765 43210" /></Field>
        <label className="flex items-center gap-2 self-end text-sm"><input type="checkbox" name="enabled" defaultChecked={page.enabled} className="h-4 w-4 accent-[rgb(var(--accent))]" /> Page is public</label>
        <div className="md:col-span-2 flex justify-end"><Submit>Save demo page</Submit></div>
      </form>
      <div className="border-t border-line p-5">
        <h3 className="text-sm font-semibold">Demo requests ({reqs.length})</h3>
        {reqs.length === 0 ? <p className="mt-2 text-sm text-muted">No one has requested a demo yet.</p> : (
          <ul className="mt-3 divide-y divide-line text-sm">
            {reqs.map((r) => (
              <li key={r.id} className="py-2.5">
                <span className="font-medium">{r.name}</span> · <a className="text-accent underline" href={`mailto:${r.email}`}>{r.email}</a>{r.phone && <> · {r.phone}</>}
                <span className="ml-2 text-xs text-muted">{r.createdAt.toLocaleString("en-IN")}</span>
                {r.message && <p className="mt-1 text-muted">{r.message}</p>}
              </li>
            ))}
          </ul>
        )}
      </div>
    </Card>
  );
}
