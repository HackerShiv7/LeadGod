import Link from "next/link";
import { desc, eq } from "drizzle-orm";
import { Lock, MessageCircle } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany } from "@/components/app/misc";
import { Button } from "@/components/ui/button";
import { balance, billingOn, priceOf, rupees } from "@/lib/billing/wallet";
import { canHaveWhatsApp, prettyPhone, toE164 } from "@/lib/whatsapp/phone";
import { disconnectWhatsApp, findPhones, saveWhatsApp, sendWhatsApp } from "../actions/whatsapp";

export default async function WhatsApp({ searchParams }: { searchParams: Promise<Flashable> }) {
  const { ws, company, session } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  const guest = session.user.isGuest;

  if (guest) {
    return (
      <>
        <PageHeader title="WhatsApp" description="Find phone numbers and message businesses on WhatsApp from your own number." />
        <Card>
          <div className="flex flex-col items-start gap-4 p-6">
            <div className="flex items-center gap-3"><MessageCircle className="h-6 w-6 text-accent" /><p className="font-medium">Reach businesses where they reply fastest.</p></div>
            <ul className="list-disc space-y-1 pl-5 text-sm text-muted">
              <li>We look for public phone numbers on each lead&apos;s website.</li>
              <li>You connect your own WhatsApp Business number. Messages go out from it.</li>
              <li>You pick who to message and press send. Nothing is sent on its own.</li>
            </ul>
            <Link href="/sign-up?claim=1"><Button disabled aria-disabled className="gap-2"><Lock className="h-4 w-4" /> Locked in the demo</Button></Link>
            <p className="text-xs text-muted">Create a free account to unlock WhatsApp. <Link className="text-accent underline" href="/sign-up?claim=1">Sign up</Link></p>
          </div>
        </Card>
      </>
    );
  }

  const [acct] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
  const leads = await db.select().from(schema.discoveredCompanies).where(eq(schema.discoveredCompanies.companyId, company.id)).orderBy(desc(schema.discoveredCompanies.fitScore)).limit(100);
  const rows = leads.filter((l) => l.workspaceId === ws).map((l) => { const e = l.phone ? toE164(l.phone) : null; return { l, e, ok: e ? canHaveWhatsApp(e) : false }; });
  const history = await db.select().from(schema.whatsappMessages).where(eq(schema.whatsappMessages.workspaceId, ws)).orderBy(desc(schema.whatsappMessages.createdAt)).limit(15);
  const on = billingOn();
  const bal = await balance(ws);

  return (
    <>
      <PageHeader title="WhatsApp" description="Find phone numbers and message businesses from your own WhatsApp Business number." />
      <Flash {...q} />
      <Card>
        <CardHeader title="1. Connect your WhatsApp Business number" description="From Meta's WhatsApp Manager: the Phone number ID, a permanent access token, and the name of a template Meta has approved." />
        <form action={saveWhatsApp} className="grid gap-4 p-5 md:grid-cols-2">
          <Field label="Phone number ID"><Input name="phoneNumberId" inputMode="numeric" defaultValue={acct?.phoneNumberId} placeholder="109876543210987" required /></Field>
          <Field label="Access token" hint={acct ? "Saved and hidden. Leave empty to keep it." : "Stored encrypted. Never shown again."}><Input name="token" type="password" autoComplete="off" placeholder={acct ? "••••••••" : "EAAG…"} required={!acct} /></Field>
          <Field label="Approved template name" hint="Exactly as in WhatsApp Manager, e.g. demo_invite."><Input name="templateName" defaultValue={acct?.templateName} placeholder="demo_invite" required /></Field>
          <Field label="Template language"><Input name="templateLang" defaultValue={acct?.templateLang ?? "en"} placeholder="en" /></Field>
          <div className="md:col-span-2 flex items-center justify-between">
            <p className="text-sm text-muted">{acct ? `Connected: ${acct.displayNumber || acct.phoneNumberId}` : "Not connected."}</p>
            <div className="flex gap-2">
              {acct && <Submit formAction={disconnectWhatsApp} variant="danger" formNoValidate>Disconnect</Submit>}
              <Submit>{acct ? "Update" : "Connect"}</Submit>
            </div>
          </div>
        </form>
      </Card>

      <form className="mt-6 space-y-6">
        <Card>
          <CardHeader title="2. Choose companies" description="Mobile numbers can receive WhatsApp. Landline numbers are skipped." />
          <div className="overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="text-left text-muted"><tr><th className="w-10 p-3" /><th className="p-3">Company</th><th className="p-3">Phone</th><th className="p-3">WhatsApp</th></tr></thead>
              <tbody>
                {rows.length === 0 && <tr><td className="p-3 text-muted" colSpan={4}>No companies yet. Run the Agent Pipeline first.</td></tr>}
                {rows.map(({ l, e, ok }) => (
                  <tr key={l.id} className="border-t border-line">
                    <td className="p-3"><input type="checkbox" name="lead" value={l.id} aria-label={`Select ${l.name}`} className="h-4 w-4" /></td>
                    <td className="p-3">{l.name}<span className="block text-xs text-muted">{l.city ?? l.domain ?? ""}</span></td>
                    <td className="p-3 whitespace-nowrap">{e ? prettyPhone(e) : <span className="text-muted">none found</span>}</td>
                    <td className="p-3">{!e ? "—" : ok ? <span className="text-ok">Likely</span> : <span className="text-muted">Landline</span>}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
          <div className="border-t border-line p-4"><Submit formAction={findPhones} variant="secondary">Find phone numbers for ticked companies</Submit></div>
        </Card>

        <Card>
          <CardHeader title="3. Write and send" description="Fill the template's variables. Use {name} for the business name and {demo} for your demo link." />
          <div className="grid gap-4 p-5 md:grid-cols-2">
            <Field label="Variable 1"><Input name="p1" defaultValue="{name}" /></Field>
            <Field label="Variable 2 (optional)"><Input name="p2" defaultValue="{demo}" /></Field>
            <label className="md:col-span-2 flex items-start gap-2 text-sm"><input type="checkbox" name="consent" value="yes" className="mt-0.5 h-4 w-4" />
              <span>I confirm these businesses may be messaged on WhatsApp and I will stop if anyone asks me to. WhatsApp&apos;s business policy and Indian telecom rules apply to me as the sender.</span></label>
            <div className="md:col-span-2 flex items-center justify-between gap-3">
              <p className="text-sm text-muted">{on ? `${rupees(priceOf("whatsapp"))} per message · balance ${rupees(bal)} ` : "No charge on this server."}{on && <Link className="text-accent underline" href="/app/billing">Add money</Link>}</p>
              <Submit formAction={sendWhatsApp} disabled={!acct}>Send to ticked companies</Submit>
            </div>
          </div>
        </Card>
      </form>

      <Card className="mt-6">
        <CardHeader title="Recent messages" />
        <ul className="divide-y divide-line text-sm">
          {history.length === 0 && <li className="p-4 text-muted">Nothing sent yet.</li>}
          {history.map((m) => <li key={m.id} className="flex flex-wrap justify-between gap-2 p-3"><span>{prettyPhone(m.toPhone)} · {m.templateName}</span><span className={m.status === "sent" ? "text-ok" : "text-bad"}>{m.status}{m.error ? `: ${m.error}` : ""}</span></li>)}
        </ul>
      </Card>
    </>
  );
}
