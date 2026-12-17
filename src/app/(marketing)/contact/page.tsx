import type { Metadata } from "next";

export const metadata: Metadata = { title: "Contact", description: "Contact the owner of LeadGod, HackOver Security Private Limited." };

const OWNER = { name: "Dhinesh Angamuthu", role: "CEO & Founder", company: "HackOver Security Private Limited", email: "ceo@hackoversecurity.org" };

export default function ContactPage() {
  return (
    <article className="mx-auto max-w-3xl px-5 pb-24 pt-32 text-ink-2">
      <h1 className="font-display text-4xl text-ink md:text-5xl">Contact</h1>
      <p className="mt-4 leading-relaxed">Questions about LeadGod, your account, billing, or how we handle data? Write to the owner directly.</p>
      <section className="mt-10 rounded-2xl border border-ink/15 bg-ink/5 p-6 md:p-8" aria-labelledby="owner">
        <p className="text-sm uppercase tracking-wide text-ink-3">Legal owner of this service</p>
        <h2 id="owner" className="mt-2 text-2xl font-semibold text-ink">{OWNER.name}</h2>
        <p className="text-ink-3">{OWNER.role}</p>
        <p className="mt-4 font-medium text-ink">{OWNER.company}</p>
        <p className="mt-4">
          <span className="text-ink-3">Email: </span>
          <a className="text-brand underline" href={`mailto:${OWNER.email}`}>{OWNER.email}</a>
        </p>
      </section>
      <p className="mt-8 text-sm text-ink-3">For payment or refund questions, see our <a className="text-brand underline" href="/payment-terms">Payment Terms</a>. For the rules of using the service, see the <a className="text-brand underline" href="/terms">Terms and Conditions</a> and <a className="text-brand underline" href="/privacy">Privacy Policy</a>.</p>
    </article>
  );
}
