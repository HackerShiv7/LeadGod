import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany } from "@/components/app/misc";
import { saveProfile } from "../actions/core";
import { DemoLinkButton } from "@/components/app/demo-link-button";
import { DemoPageCard } from "@/components/app/demo-page-card";

export default async function Profile({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { company, session } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const [p] = await db.select().from(schema.companyProfiles).where(eq(schema.companyProfiles.companyId, company.id));
  const accounts = await db.select().from(schema.emailAccounts).where(eq(schema.emailAccounts.workspaceId, company.workspaceId));
  const j = (a: string[]) => a.join(", ");
  return (
    <>
      <PageHeader title={`${company.name}: profile`} description="This is the context the AI reads when it plans searches, scores leads and writes emails. The more specific you are, the better the results." />
      <Flash {...q} />
      <form action={saveProfile} className="space-y-6">
        <input type="hidden" name="companyId" value={company.id} />
        <Card>
          <CardHeader title="What you sell" />
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Business description" className="md:col-span-2"><Textarea name="description" defaultValue={p.description} rows={3} /></Field>
            <Field label="Products and services" hint="One clear sentence works best, e.g. “online booking software for dental clinics”."><Textarea name="productsServices" defaultValue={p.productsServices} rows={3} /></Field>
            <Field label="Unique selling propositions"><Textarea name="usps" defaultValue={p.uniqueSellingPropositions} rows={3} /></Field>
            <Field label="Customer pain points you solve"><Textarea name="painPoints" defaultValue={p.painPoints} rows={3} /></Field>
            <Field label="Competitors"><Textarea name="competitors" defaultValue={p.competitors} rows={3} /></Field>
          </div>
        </Card>
        <Card>
          <CardHeader title="Who you sell to" />
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Ideal customer profile" className="md:col-span-2"><Textarea name="idealCustomerProfile" defaultValue={p.idealCustomerProfile} rows={3} /></Field>
            <Field label="Target industries" hint="Comma separated, e.g. dental clinic, orthodontist."><Input name="targetIndustries" defaultValue={j(p.targetIndustries)} /></Field>
            <Field label="Excluded industries"><Input name="excludedIndustries" defaultValue={j(p.excludedIndustries)} /></Field>
            <Field label="Target countries"><Input name="targetCountries" defaultValue={j(p.targetCountries)} /></Field>
            <Field label="Target regions / cities" hint="Used as the search location, e.g. Austin, Texas."><Input name="targetRegions" defaultValue={j(p.targetRegions)} /></Field>
            <Field label="Target company size"><Input name="companySize" defaultValue={p.companySize} placeholder="5–30 employees" /></Field>
            <fieldset className="space-y-2">
              <legend className="text-[13px] font-medium">Preferred lead sources</legend>
              {[["osm", "OpenStreetMap (free)"], ["exa", "Exa (paid, needs key)"]].map(([v, l]) => (
                <label key={v} className="flex items-center gap-2 text-sm"><input type="checkbox" name="preferredSources" value={v} defaultChecked={p.preferredSources.includes(v)} className="h-4 w-4 accent-[rgb(var(--accent))]" />{l}</label>
              ))}
            </fieldset>
          </div>
        </Card>
        <Card>
          <CardHeader title="Sending identity" description="Required before any campaign can start." />
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Sender name"><Input name="senderName" defaultValue={p.senderName} placeholder="Jane Doe" /></Field>
            <div className="space-y-2"><Field label="Demo booking link" hint="Optional. Calendly, Cal.com, any public URL, or let us build a demo page for you."><Input name="bookingUrl" defaultValue={p.bookingUrl} placeholder="https://cal.com/you/demo" /></Field><DemoLinkButton back="/app/profile" guest={session.user.isGuest} existing={false} /></div>
            <Field label="Postal address" hint="Added to the footer of every email (CAN-SPAM)."><Input name="postalAddress" defaultValue={p.postalAddress} placeholder="123 Main St, Austin, TX 78701" /></Field>
            <div className="md:col-span-2 text-sm text-muted">Connected mailboxes: {accounts.length ? accounts.map((a) => a.email).join(", ") : "none. Add one in Integrations."}</div>
          </div>
        </Card>
        <div className="sticky bottom-4 flex justify-end"><Submit size="lg" className="shadow-lg">Save profile</Submit></div>
      </form>
      <DemoPageCard companyId={company.id} />
    </>
  );
}
