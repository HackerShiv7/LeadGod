import { LINK_SIGN_UP } from "@/lib/site-links";
import Link from "next/link";
import { Nav } from "@/components/marketing/nav";
import { Footer } from "@/components/marketing/footer";

export const metadata = { title: "Documentation", description: "Set up, configure and run the platform locally." };
const name = process.env.PRODUCT_NAME ?? "LeadGod";

const Section = ({ id, title, children }: { id: string; title: string; children: React.ReactNode }) => (
  <section id={id} className="scroll-mt-24 border-t border-ink/10 py-10 first:border-0"><h2 className="text-2xl font-semibold tracking-tight">{title}</h2><div className="mt-4 space-y-3 leading-relaxed text-ink-2 [&_code]:rounded [&_code]:bg-ink/5 [&_code]:px-1.5 [&_code]:py-0.5 [&_code]:text-[13px] [&_pre]:overflow-x-auto [&_pre]:rounded-xl [&_pre]:bg-ink [&_pre]:p-4 [&_pre]:text-[13px] [&_pre]:text-paper [&_ul]:list-disc [&_ul]:pl-5">{children}</div></section>
);

export default function Docs() {
  return (
    <div className="marketing-body min-h-screen">
      <Nav name={name} />
      <main className="mx-auto grid max-w-5xl gap-10 px-5 py-14 lg:grid-cols-[200px_1fr]">
        <aside className="hidden lg:block"><nav className="sticky top-24 space-y-2 text-sm">{[["start", "Quick start"], ["env", "Configuration"], ["pipeline", "How the pipeline works"], ["sources", "Data sources"], ["safety", "Sending safeguards"], ["demo", "Demo mode"], ["license", "Licensing"]].map(([i, l]) => <a key={i} href={`#${i}`} className="block text-ink-3 hover:text-brand">{l}</a>)}</nav></aside>
        <article className="min-w-0">
          <h1 className="text-4xl font-semibold tracking-tight">Documentation</h1>
          <Section id="start" title="Quick start"><pre>{`npm install\ncp .env.example .env   # add keys you have\nnpm run setup          # create the database\nnpm run dev            # http://localhost:3000\nnpm run worker         # schedules, queue, replies`}</pre><p>Sign up, add your company, fill in its profile, write a lead brief and run discovery. Connect a mailbox (or add a dry-run mailbox) before starting a campaign.</p></Section>
          <Section id="env" title="Configuration"><p>Everything lives in <code>.env</code>. Missing keys switch that module to a labeled fallback.</p><ul><li><code>OPENAI_API_KEY</code>: AI queries, enrichment and copy. Any OpenAI-compatible endpoint via <code>OPENAI_BASE_URL</code>.</li><li><code>EXA_API_KEY</code>: paid web discovery with cost approval.</li><li><code>ZEROBOUNCE_API_KEY</code> / <code>REOON_API_KEY</code>: mailbox-level verification.</li><li><code>GOOGLE_*</code> / <code>MICROSOFT_*</code>: mailbox OAuth.</li><li><code>ENCRYPTION_KEY</code>: 32-byte hex key for stored credentials.</li></ul></Section>
          <Section id="pipeline" title="How the pipeline works"><p>Profile and brief → planned queries → discovery (OpenStreetMap, Exa) → de-duplication with provenance → website read for buying signals → decision-makers from public pages (max two) → email discovery and verification → fit score → draft sequences → your approval → sending → reply classification.</p></Section>
          <Section id="sources" title="Data sources and trade-offs"><p>Lead tools find companies in three ways, each trading speed against freshness.</p><ul><li><b>Live local crawl (included, free).</b> OpenStreetMap finds real local businesses and Wikidata finds larger institutions (universities, hospitals, banks, software companies, hotels, law firms). Then each company&apos;s own website is read live. Signals today: no online booking, no contact form, website basics missing, hiring, advertising tracking, no analytics, expansion wording, no services page. Each has evidence and a source URL. Slower, always current. Up to four sites are analysed at once.</li><li><b>Live-web semantic search (included with <code>EXA_API_KEY</code>).</b> Plain-language queries across the open web. Fast. Paid, so the cost is shown and needs your approval.</li><li><b>Pre-indexed B2B database (not included).</b> Instant lists with revenue and tech-stack filters, refreshed every few weeks. LeadGod does not ship or resell one.</li></ul><p>Plain-English search on the Discovery page (<i>dental clinics in Austin, Texas without online booking</i>) is parsed instantly without an AI call into an industry, a place and a signal filter. The Leads page can filter by any signal and shows when each lead was last checked.</p></Section>
          <Section id="safety" title="Sending safeguards"><ul><li>Human approval is default. A campaign starts only from “Create and Start Campaign”.</li><li>Only VERIFIED addresses send. INVALID, suppressed and unsubscribed never do.</li><li>A pre-send gate runs again at send time: merge tags, link count, plain text, postal address, unsubscribe link.</li><li>Daily and hourly limits, office hours in the mailbox time zone, retries with back-off, Message-IDs, List-Unsubscribe headers.</li><li>The AI never answers ambiguous, legal or sensitive replies. Unsubscribes suppress instantly.</li></ul></Section>
          <Section id="demo" title="Demo mode"><p>Without keys you can still rehearse: choose the <b>Demo data</b> source in discovery and a <b>dry-run mailbox</b>. Demo leads sit on <code>.example</code> domains, carry a Demo badge, and dry-run sends are stored as “simulated”. Analytics exclude both.</p></Section>
          <Section id="license" title="Licensing"><p>The reference projects <code>ethanplusai/sellbird</code> and <code>cmn-labs/autogtm</code> are AGPL-3.0. No code was copied from either; only product ideas informed this build. See <code>docs/PLAN.md</code>.</p></Section>
          <p className="mt-6"><Link href={LINK_SIGN_UP} className="rounded-xl bg-ink px-5 py-3 text-sm font-medium text-paper">Get started</Link></p>
        </article>
      </main>
      <Footer name={name} />
    </div>
  );
}
