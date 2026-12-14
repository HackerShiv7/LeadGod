import type { ReactNode } from "react";

/** Where payment, refund and grievance requests go. Change it here and every legal page follows. */
export const LEGAL_CONTACT_EMAIL = "seller+439b50e541ab4fd4b70e9475a88a4f56@instamojo.com";
export const LEGAL_UPDATED = "14 December 2026";

export type LegalSection = { title: string; body: (string | string[])[] };

const render = (b: string | string[], i: number): ReactNode =>
  Array.isArray(b)
    ? <ul key={i} className="mt-3 list-disc space-y-2 pl-6">{b.map((x) => <li key={x}>{x}</li>)}</ul>
    : <p key={i} className="mt-3">{b}</p>;

/** One layout for every legal page: a title, the date, an optional intro and numbered sections. */
export function LegalPage({ title, intro, sections }: { title: string; intro?: string[]; sections: LegalSection[] }) {
  return (
    <article className="mx-auto max-w-3xl px-5 pb-24 pt-32 text-ink-2">
      <h1 className="font-display text-4xl text-ink md:text-5xl">{title}</h1>
      <p className="mt-3 text-sm text-ink-3">Last updated {LEGAL_UPDATED}</p>
      <div className="mt-8 leading-relaxed">{intro?.map((p, i) => <p key={i} className="mb-3">{p}</p>)}</div>
      {sections.map((s, n) => (
        <section key={s.title} className="mt-10" aria-labelledby={`s${n}`}>
          <h2 id={`s${n}`} className="text-xl font-semibold text-ink">{n + 1}. {s.title}</h2>
          <div className="leading-relaxed">{s.body.map(render)}</div>
        </section>
      ))}
      <p className="mt-12 border-t border-ink/10 pt-6 text-sm text-ink-3">Questions about these terms: <a className="text-brand underline" href={`mailto:${LEGAL_CONTACT_EMAIL}`}>{LEGAL_CONTACT_EMAIL}</a></p>
    </article>
  );
}
