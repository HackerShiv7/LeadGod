import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { eq } from "drizzle-orm";
import { db, schema } from "@/lib/db";
import { validSlug } from "@/lib/demo/page";
import { requestDemo } from "./actions";

export const dynamic = "force-dynamic";

async function load(slug: string) {
  if (!validSlug(slug)) return null;
  const [page] = await db.select().from(schema.demoPages).where(eq(schema.demoPages.slug, slug));
  if (!page || !page.enabled) return null;
  const [company] = await db.select({ name: schema.companies.name, website: schema.companies.website }).from(schema.companies).where(eq(schema.companies.id, page.companyId));
  return { page, company };
}

export async function generateMetadata({ params }: { params: Promise<{ slug: string }> }): Promise<Metadata> {
  const d = await load((await params).slug);
  return d ? { title: `${d.page.headline} · Book a demo`, description: d.page.summary.slice(0, 160) } : { title: "Not found" };
}

const input = "w-full rounded-lg border border-line bg-bg px-3 h-11 text-sm text-fg placeholder:text-muted/70 focus:border-accent focus:outline-none focus:ring-2 focus:ring-accent/25";

export default async function DemoPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ sent?: string; err?: string }> }) {
  const { slug } = await params;
  const q = await searchParams;
  const d = await load(slug);
  if (!d) notFound();
  const { page, company } = d;
  return (
    <main className="min-h-screen bg-bg text-fg">
      <div className="mx-auto max-w-5xl px-5 py-14 md:py-20">
        <p className="text-sm font-medium uppercase tracking-wide text-accent">{company?.name}</p>
        <h1 className="mt-3 max-w-3xl font-display text-4xl leading-tight md:text-6xl">{page.headline}</h1>
        {page.summary && <p className="mt-5 max-w-2xl text-lg text-muted">{page.summary}</p>}
        <div className="mt-12 grid gap-10 md:grid-cols-2">
          <section aria-labelledby="why">
            {page.bullets.length > 0 && (<>
              <h2 id="why" className="text-xl font-semibold">Why teams choose us</h2>
              <ul className="mt-4 space-y-3">{page.bullets.map((b) => <li key={b} className="flex gap-3"><span aria-hidden className="mt-2 h-1.5 w-1.5 shrink-0 rounded-full bg-accent" />{b}</li>)}</ul>
            </>)}
            <h2 className="mt-10 text-xl font-semibold">Talk to us</h2>
            <dl className="mt-4 space-y-2 text-sm">
              {page.contactName && <div className="flex gap-2"><dt className="w-16 text-muted">Name</dt><dd>{page.contactName}</dd></div>}
              {page.contactEmail && <div className="flex gap-2"><dt className="w-16 text-muted">Email</dt><dd><a className="text-accent underline" href={`mailto:${page.contactEmail}`}>{page.contactEmail}</a></dd></div>}
              {page.contactPhone && <div className="flex gap-2"><dt className="w-16 text-muted">Phone</dt><dd><a className="text-accent underline" href={`tel:${page.contactPhone.replace(/[^\d+]/g, "")}`}>{page.contactPhone}</a></dd></div>}
              {company?.website && <div className="flex gap-2"><dt className="w-16 text-muted">Website</dt><dd><a className="text-accent underline" rel="noopener noreferrer" href={company.website}>{company.website.replace(/^https?:\/\//, "")}</a></dd></div>}
            </dl>
          </section>
          <section aria-labelledby="book" className="rounded-2xl border border-line bg-raised p-6">
            <h2 id="book" className="text-xl font-semibold">Book a demo</h2>
            {q.sent ? (
              <p role="status" className="mt-4 rounded-lg border border-ok/30 bg-ok/10 p-4 text-sm text-ok">Thanks. We received your request and will get back to you soon.</p>
            ) : (
              <form action={requestDemo} className="mt-4 space-y-3">
                <input type="hidden" name="slug" value={slug} />
                <div aria-hidden className="absolute -left-[9999px]"><label>Website<input name="website" tabIndex={-1} autoComplete="off" /></label></div>
                {q.err && <p role="alert" className="text-sm text-bad">{q.err}</p>}
                <label className="block text-sm">Your name<input name="name" required maxLength={80} autoComplete="name" className={input} /></label>
                <label className="block text-sm">Work email<input name="email" type="email" required maxLength={120} autoComplete="email" className={input} /></label>
                <label className="block text-sm">Phone (optional)<input name="phone" type="tel" maxLength={24} autoComplete="tel" className={input} /></label>
                <label className="block text-sm">What would you like to see? (optional)<textarea name="message" maxLength={600} rows={3} className={`${input} h-auto py-2`} /></label>
                <button className="h-11 w-full rounded-lg bg-accent text-sm font-medium text-accent-fg hover:brightness-110">Request a demo</button>
                <p className="text-xs text-muted">We only use these details to answer your request.</p>
              </form>
            )}
          </section>
        </div>
        <p className="mt-16 text-xs text-muted">Page created with LeadGod.</p>
      </div>
    </main>
  );
}
