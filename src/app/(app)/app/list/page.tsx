import Link from "next/link";
import { eq } from "drizzle-orm";
import { FileSpreadsheet, Lock } from "lucide-react";
import { db, schema } from "@/lib/db";
import { appContext } from "@/lib/app/context";
import { PageHeader } from "@/components/app/page-header";
import { Card, CardHeader } from "@/components/ui/card";
import { Field, Input, Textarea } from "@/components/ui/form";
import { Submit } from "@/components/app/submit";
import { Flash, type Flashable } from "@/components/app/flash";
import { NoCompany } from "@/components/app/misc";
import { Button } from "@/components/ui/button";
import { balance, billingOn, priceOf, rupees } from "@/lib/billing/wallet";
import { canHaveWhatsApp, prettyPhone, toE164 } from "@/lib/whatsapp/phone";
import { batchPeople, validBatch } from "@/lib/lists/batch";
import { whatsappProgress } from "@/lib/lists/whatsapp-job";
import { emailList, importList, whatsappList } from "../actions/list";

const tone = (s: string) => (s === "VERIFIED" ? "text-ok" : s === "INVALID" ? "text-bad" : "text-muted");

export default async function MyList({ searchParams }: { searchParams: Promise<Flashable & { batch?: string }> }) {
  const { ws, company, session } = await appContext();
  const q = await searchParams;
  if (!company) return <NoCompany />;
  if (session.user.isGuest) {
    return (
      <>
        <PageHeader title="Send to my list" description="Upload your own contacts and send one message to all of them by email and WhatsApp." />
        <Card><div className="flex flex-col items-start gap-3 p-6">
          <div className="flex items-center gap-3"><FileSpreadsheet className="h-6 w-6 text-accent" /><p className="font-medium">Bring your own customer list.</p></div>
          <p className="text-sm text-muted">Upload an Excel or CSV file with names, emails and phone numbers, write one message, and send it to everyone at once.</p>
          <Link href="/sign-up?claim=1"><Button disabled aria-disabled className="gap-2"><Lock className="h-4 w-4" /> Locked in the demo</Button></Link>
          <p className="text-xs text-muted">Create an account to unlock it. <Link className="text-accent underline" href="/sign-up?claim=1">Sign up</Link></p>
        </div></Card>
      </>
    );
  }

  const batch = q.batch && validBatch(q.batch) ? q.batch : "";
  const people = batch ? await batchPeople(ws, batch) : [];
  const [acct] = await db.select().from(schema.whatsappAccounts).where(eq(schema.whatsappAccounts.workspaceId, ws));
  const [box] = await db.select({ id: schema.emailAccounts.id }).from(schema.emailAccounts).where(eq(schema.emailAccounts.workspaceId, ws)).limit(1);
  const withEmail = people.filter((p) => p.contact?.email);
  const checking = withEmail.filter((p) => p.contact!.emailStatus === "UNKNOWN").length;
  const ready = withEmail.filter((p) => p.contact!.emailStatus === "VERIFIED").length;
  const unconfirmed = withEmail.filter((p) => ["RISKY", "GUESS"].includes(p.contact!.emailStatus)).length;
  const mobiles = people.filter((p) => { const e = p.lead.phone ? toE164(p.lead.phone) : null; return e && canHaveWhatsApp(e); }).length;
  const bal = await balance(ws), on = billingOn();
  const wa = batch ? await whatsappProgress(ws, batch) : null;

  return (
    <>
      <PageHeader title="Send to my list" description="Upload your own contacts, write one message, and send it to everyone by email and WhatsApp." />
      <Flash {...q} />
      <Card>
        <CardHeader title="1. Upload your list" description="An Excel (.xlsx) or CSV file with columns named Name, Email and Phone. Up to 2,000 people." />
        <form action={importList} className="grid gap-4 p-5 md:grid-cols-2">
          <Field label="File"><Input name="file" type="file" accept=".xlsx,.csv,.txt" required /></Field>
          <label className="flex items-start gap-2 self-end text-sm"><input type="checkbox" name="permission" value="yes" className="mt-1 h-4 w-4" required /> I have permission to contact these people, and I will honour any request to stop.</label>
          <div className="md:col-span-2"><Submit>Upload and check list</Submit></div>
        </form>
      </Card>

      {batch && (
        <>
          <Card className="mt-6">
            <CardHeader title="2. Check your list" description={`${people.length} people. ${checking ? `Checking ${checking} email address${checking > 1 ? "es" : ""}… refresh in a minute.` : "Email checks are done."}`} />
            <div className="grid gap-3 p-5 text-sm sm:grid-cols-4">
              <p><b className="text-lg">{ready}</b><br /><span className="text-muted">emails ready to send</span></p>
              <p><b className="text-lg">{unconfirmed}</b><br /><span className="text-muted">emails unconfirmed</span></p>
              <p><b className="text-lg">{withEmail.length - ready - unconfirmed - checking}</b><br /><span className="text-muted">emails not usable</span></p>
              <p><b className="text-lg">{mobiles}</b><br /><span className="text-muted">mobiles for WhatsApp</span></p>
            </div>
            <div className="max-h-80 overflow-auto border-t border-line">
              <table className="w-full text-sm">
                <thead className="sticky top-0 bg-surface text-left text-muted"><tr><th className="p-3">Name</th><th className="p-3">Email</th><th className="p-3">Phone</th></tr></thead>
                <tbody>{people.map((p) => { const e = p.lead.phone ? toE164(p.lead.phone) : null; return (
                  <tr key={p.lead.id} className="border-t border-line">
                    <td className="p-3">{p.lead.name}</td>
                    <td className="p-3">{p.contact?.email ?? <span className="text-muted">none</span>}{p.contact?.email && <span className={`ml-2 text-xs ${tone(p.contact.emailStatus)}`}>{p.contact.emailStatus === "UNKNOWN" ? "checking" : p.contact.emailStatus.toLowerCase()}</span>}</td>
                    <td className="p-3 whitespace-nowrap">{e ? prettyPhone(e) : <span className="text-muted">none</span>}{e && !canHaveWhatsApp(e) && <span className="ml-2 text-xs text-muted">landline</span>}</td>
                  </tr>); })}</tbody>
              </table>
            </div>
          </Card>

          <div className="mt-6 grid gap-6 lg:grid-cols-2">
            <Card>
              <CardHeader title="3a. Email everyone" description="Becomes a draft campaign. You review it and press Create and Start Campaign before anything is sent." />
              <form action={emailList} className="grid gap-4 p-5">
                <input type="hidden" name="batch" value={batch} />
                <Field label="Subject" hint="{name} becomes each person's first name."><Input name="subject" maxLength={200} placeholder="A quick note for you, {name}" required /></Field>
                <Field label="Message"><Textarea name="body" rows={8} maxLength={5000} placeholder={"Hi {name},\n\n…"} required /></Field>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="allowRisky" className="mt-1 h-4 w-4" /> Also send to unconfirmed addresses ({unconfirmed})</label>
                <p className="text-xs text-muted">Your postal address and an unsubscribe link are added to every email. People who unsubscribed before are never emailed.{!box && " Connect a mailbox first."} {on && <>Each email costs {rupees(priceOf("email"))}; balance {rupees(bal)}.</>}</p>
                <div><Submit disabled={!box}>Create email draft</Submit></div>
              </form>
            </Card>
            <Card>
              <CardHeader title="3b. WhatsApp everyone" description="Sends your approved template to every mobile number in the list." />
              <form action={whatsappList} className="grid gap-4 p-5">
                <input type="hidden" name="batch" value={batch} />
                <Field label="Template text 1" hint="Fills your template's first {{1}}. {name} becomes the first name."><Input name="p1" maxLength={300} placeholder="{name}" /></Field>
                <Field label="Template text 2" hint="Fills {{2}} if your template has one."><Input name="p2" maxLength={300} /></Field>
                <fieldset className="grid gap-2 text-sm">
                  <legend className="mb-1 font-medium">Sending speed</legend>
                  <label className="flex items-start gap-2"><input type="radio" name="speed" value="careful" defaultChecked className="mt-1 h-4 w-4" /><span><b>Careful (recommended)</b>: about 40 messages a minute. Gentler on your number&apos;s quality rating. {mobiles > 0 && <span className="text-muted">About {Math.max(1, Math.ceil(mobiles / 40))} min for {mobiles} people.</span>}</span></label>
                  <label className="flex items-start gap-2"><input type="radio" name="speed" value="fast" className="mt-1 h-4 w-4" /><span><b>Fast</b>: about 20 at a time, around a minute. <span className="text-amber-400">Meta&apos;s limits and your quality rating apply to your own WhatsApp number. Sending fast makes a low-tier or poorly rated number reach its daily cap sooner, and complaints can lower its rating. Use it only if your number is verified and has a high limit.</span></span></label>
                </fieldset>
                <label className="flex items-start gap-2 text-sm"><input type="checkbox" name="consent" value="yes" className="mt-1 h-4 w-4" required /> These people may be messaged on WhatsApp.</label>
                <p className="text-xs text-muted">{acct ? `Sends from ${acct.displayNumber || acct.phoneNumberId}.` : <>Connect your WhatsApp number first on the <Link className="text-accent underline" href="/app/whatsapp">WhatsApp page</Link>.</>} Landlines and numbers messaged in the last 30 days are skipped. {on && <>Each message costs {rupees(priceOf("whatsapp"))}; balance {rupees(bal)}.</>}</p>
                {wa && (wa.running || wa.sent + wa.failed > 0) && <p className="rounded-lg border border-line bg-raised p-3 text-sm">{wa.running && <meta httpEquiv="refresh" content="10" />}{wa.running ? "Sending… " : "Done. "}<b>{wa.sent}</b> sent{wa.failed ? <>, <b>{wa.failed}</b> failed (refunded)</> : null} of {mobiles} mobiles.</p>}
                <div><Submit disabled={!acct || !mobiles || !!wa?.running}>Send WhatsApp to {mobiles} people</Submit></div>
              </form>
            </Card>
          </div>
        </>
      )}
    </>
  );
}
