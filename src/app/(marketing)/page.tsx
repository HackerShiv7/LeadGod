import { LINK_START, LINK_SIGN_UP } from "@/lib/site-links";
import Link from "next/link";
import { ArrowRight, Check, Compass, Database, Gauge, Globe2, Lock, Mail, Search, Target, Telescope, MapPinned, PenLine, Radar, ShieldCheck, Sparkles, Users, Workflow } from "lucide-react";
import { HeroForm } from "@/components/marketing/hero-form";
import { Reveal } from "@/components/marketing/reveal";
import { Hero3D } from "@/components/marketing/hero-3d";
import { TiltCard } from "@/components/marketing/tilt-card";
import { AgentsRing } from "@/components/marketing/agents-ring";
import { Magnetic } from "@/components/marketing/magnetic";
import { ParticleField } from "@/components/marketing/particle-field";
import { AnalyticsPanel, AutopilotPanel, DashboardPreview, EmailPanel, EnrichPanel, ReplyPanel, SignalPanel } from "@/components/marketing/mockups";

const Serif = ({ children }: { children: React.ReactNode }) => <em className="font-serif font-normal italic text-brand">{children}</em>;

const Eyebrow = ({ children }: { children: React.ReactNode }) => (
  <div className="mb-4 inline-flex items-center gap-2 rounded-full border border-ink/10 bg-white/70 px-3 py-1 text-xs font-medium text-ink-2">
    <span className="h-1.5 w-1.5 rounded-full bg-brand" />{children}
  </div>
);

function Feature({ id, eyebrow, title, body, points, visual, flip, dark }: { id?: string; eyebrow: string; title: React.ReactNode; body: string; points: string[]; visual: React.ReactNode; flip?: boolean; dark?: boolean }) {
  return (
    <section id={id} className={dark ? "band bg-ink py-24 text-paper" : "py-24"}>
      <div className="mx-auto grid max-w-6xl items-center gap-12 px-5 lg:grid-cols-2 lg:gap-20">
        <Reveal className={`min-w-0 ${flip ? "lg:order-2" : ""}`}>
          <div className={`mb-4 text-xs font-semibold uppercase tracking-[.14em] ${dark ? "text-brand-400" : "text-brand"}`}>{eyebrow}</div>
          <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">{title}</h2>
          <p className={`mt-5 max-w-lg text-lg leading-relaxed ${dark ? "text-paper/65" : "text-ink-3"}`}>{body}</p>
          <ul className="mt-7 space-y-3">
            {points.map((p) => (
              <li key={p} className="flex gap-3 text-[15px]"><Check className={`mt-0.5 h-4 w-4 shrink-0 ${dark ? "text-brand-400" : "text-brand"}`} />{p}</li>
            ))}
          </ul>
        </Reveal>
        <Reveal delay={120} className={`min-w-0 ${flip ? "lg:order-1" : ""}`}>{visual}</Reveal>
      </div>
    </section>
  );
}


const agents = [
  { i: Globe2, n: "Researcher", t: "Researches your company", d: "Reads your site and pulls your offer, keywords, location and contact details. No form to fill in.", out: "Keywords: ethical hacking, cyber forensics" },
  { i: Telescope, n: "Analyst", t: "Explores competitors", d: "Maps your market and the alternatives your customers compare you with.", out: "Competitors named on your site, plus AI suggestions to verify" },
  { i: Target, n: "Strategist", t: "Defines campaigns", d: "Splits your market into customer segments. Each becomes its own campaign.", out: "Colleges, IT companies, schools" },
  { i: Search, n: "Hunter", t: "Finds potential customers", d: "Searches OpenStreetMap and Wikidata for every segment, then reads each public site for buying signals.", out: "Signal: no online booking found on 4 pages checked" },
  { i: Users, n: "Scout", t: "Finds decision makers", d: "Up to two named people per company from their own pages, with verified emails.", out: "Principal, with the page it came from" },
  { i: PenLine, n: "Writer", t: "Writes emails, then books demos", d: "A 3-step sequence per person, ending in your booking link. You review every one.", out: "Draft ready. Nothing sends until you approve." },
];

const steps = [
  { i: Globe2, t: "Describe your business", d: "Paste your website. We read it and draft a company profile you can edit." },
  { i: Compass, t: "Write a lead brief", d: "Plain English: who you want, where, and what makes them a fit." },
  { i: Radar, t: "Discover and qualify", d: "Companies are found, checked for real signals, and scored 1–10." },
  { i: Users, t: "Find the people", d: "Up to two decision-makers per company, with sources and verified emails." },
  { i: PenLine, t: "Review and launch", d: "Read every email. One click, “Create and Start Campaign”, sends." },
];

const faqs = [
  ["Does it send emails without my approval?", "No. Human approval is the default. A campaign only starts when you click “Create and Start Campaign”. Autopilot can prepare leads on a schedule, but manual approval mode stays on unless you turn it off."],
  ["Is the data real?", "Discovery from OpenStreetMap and public websites is real. When an API key is missing, the matching module runs in a labeled Demo mode, and demo results are never counted in your analytics."],
  ["Where does my data live?", "On your machine by default (a local SQLite database). Mailbox credentials and API keys are encrypted with AES-256-GCM and never reach the browser. A cloud deployment is optional."],
  ["Which mailboxes can I connect?", "Gmail and Microsoft 365 via OAuth, or any SMTP/IMAP mailbox. A dry-run mailbox lets you rehearse a campaign without sending anything."],
  ["How do you protect deliverability and compliance?", "Only verified addresses are sendable. Suppressed and unsubscribed contacts are blocked at send time. Daily limits, office hours, a one-click unsubscribe link and your postal address are enforced before each message."],
  ["Can the AI answer replies on its own?", "It drafts, you approve. Ambiguous, legal or sensitive replies are escalated to you. Unsubscribe requests suppress the address immediately."],
];

export default function Home() {
  return (
    <>
      <ParticleField />
      {/* 1. Hero: cinematic dark, 3D scene */}
      <section className="aurora relative overflow-hidden text-fg">
        <div aria-hidden className="pointer-events-none absolute inset-x-0 bottom-0 h-40 bg-gradient-to-b from-transparent to-page" />
        <div className="relative mx-auto max-w-6xl px-5 pt-16 text-center sm:pt-16">
          <div className="animate-rise inline-flex items-center gap-2 rounded-full border border-fg/15 bg-fg/[.06] px-3 py-1 text-xs font-medium text-fg/75"><span className="h-1.5 w-1.5 rounded-full bg-pop" />Human-approved. Local-first. Open to any mailbox.</div>
          <h1 className="animate-rise mx-auto mt-6 max-w-5xl text-[2.7rem] font-semibold leading-[.98] tracking-tight [animation-delay:80ms] sm:text-7xl lg:text-8xl">
            Your AI sales team.<br /><span className="bg-gradient-to-r from-pop via-fg to-brand-400 bg-clip-text font-serif font-normal italic text-transparent">Finding customers 24/7.</span>
          </h1>
          <p className="animate-rise mx-auto mt-6 max-w-2xl text-lg leading-relaxed text-fg/65 [animation-delay:160ms] sm:text-xl">
            Paste your website. Seven agents research your market, find companies and decision-makers, and write the emails. You approve every one.
          </p>
          <div className="animate-rise mt-9 [animation-delay:240ms]"><HeroForm dark /></div>
          <div className="animate-rise mt-4 flex items-center justify-center gap-5 text-sm text-fg/55 [animation-delay:300ms]">
            <Link href="#how" className="inline-flex items-center gap-1 font-medium text-fg hover:text-pop">See how it works <ArrowRight className="h-3.5 w-3.5" /></Link>
            <span className="hidden sm:inline">No credit card · no account until you send</span>
          </div>
        </div>
        <div id="product" className="relative mx-auto mt-10 max-w-6xl px-5 pb-36 sm:mt-14">
          <Hero3D />
          <p className="-mt-6 text-center text-xs text-fg/60">Illustration with sample data. Your workspace shows only data from your own runs.</p>
        </div>
      </section>

      {/* Sources strip */}
      <section aria-label="Data sources" className="border-y border-ink/10 bg-paper-2/50 py-6">
        <div className="mx-auto flex max-w-6xl flex-wrap items-center justify-center gap-x-10 gap-y-3 px-5 text-sm text-ink-3">
          <span className="font-medium text-ink-2">Works with</span>
          {["OpenStreetMap", "Exa", "OpenAI-compatible models", "Gmail", "Microsoft 365", "SMTP / IMAP"].map((s) => <span key={s}>{s}</span>)}
        </div>
      </section>

      {/* Agent pipeline */}
      <section id="pipeline" className="band scroll-mt-28 bg-[#05040A] py-24 text-paper">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mx-auto max-w-3xl text-center">
            <div className="mb-4 text-xs font-semibold uppercase tracking-[.14em] text-brand-400">The pipeline</div>
            <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">Paste your URL. <span className="font-serif font-normal italic text-brand-400">Everything else runs itself.</span></h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-paper/65">Research your company, explore competitors, define campaigns, find customers and decision makers, write emails and book demos. No questions asked.</p>
          </Reveal>
          <AgentsRing agents={agents.map(({ n, t, d, out }) => ({ n, t, d, out }))} />
          <ol className="grid-fallback relative mt-14 grid gap-4 md:grid-cols-2 lg:hidden">
            {agents.map((a, n) => (
              <Reveal key={a.n} delay={n * 60}>
                <TiltCard className="h-full rounded-2xl"><li className="relative h-full list-none rounded-2xl border border-paper/10 bg-paper/[.04] p-6">
                  <div className="mb-5 flex items-center justify-between">
                    <span className="grid h-10 w-10 place-items-center rounded-xl bg-brand/20 text-brand-400"><a.i className="h-5 w-5" /></span>
                    <span className="font-serif text-3xl italic text-paper/30">{n + 1}</span>
                  </div>
                  <div className="text-xs font-semibold uppercase tracking-[.12em] text-brand-400">{a.n} agent</div>
                  <h3 className="mt-1 text-lg font-semibold">{a.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-paper/65">{a.d}</p>
                  <div className="mt-5 rounded-lg border border-paper/10 bg-ink/60 px-3 py-2 text-xs text-paper/80"><span className="mr-2 rounded bg-paper/10 px-1.5 py-0.5 text-[10px] uppercase tracking-wide text-paper/60">Sample</span>{a.out}</div>
                </li></TiltCard>
              </Reveal>
            ))}
          </ol>
          <p className="mt-8 text-center text-sm text-paper/55">You approve before anything is sent. Every step shows where its data came from: AI, public web, or a labeled template.</p>
          <div className="mt-8 text-center"><Magnetic><Link href={LINK_START} className="btn-fx inline-flex h-12 items-center gap-2 rounded-xl bg-paper px-6 font-medium text-ink transition active:scale-[.97] hover:bg-brand-100">Analyze my website <ArrowRight className="btn-arrow h-4 w-4" /></Link></Magnetic></div>
        </div>
      </section>

      {/* 3. How it works */}
      <section id="how" className="scroll-mt-28 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Eyebrow>How it works</Eyebrow>
            <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">From your website to a booked call, <Serif>in five steps.</Serif></h2>
          </Reveal>
          <ol className="mt-14 grid gap-4 md:grid-cols-5">
            {steps.map((s, n) => (
              <Reveal key={s.t} delay={n * 70}>
                <li className="h-full list-none rounded-2xl border border-ink/10 bg-white p-5 transition hover:-translate-y-1 hover:shadow-soft">
                  <div className="mb-5 flex items-center justify-between"><span className="grid h-10 w-10 place-items-center rounded-xl bg-brand-50 text-brand"><s.i className="h-5 w-5" /></span><span className="font-serif text-3xl italic text-ink-4">{n + 1}</span></div>
                  <h3 className="font-semibold">{s.t}</h3>
                  <p className="mt-2 text-sm leading-relaxed text-ink-3">{s.d}</p>
                </li>
              </Reveal>
            ))}
          </ol>
        </div>
      </section>

      <div id="features" />
      {/* 4. Discovery */}
      <Feature eyebrow="AI discovery" title={<>Tell it who you want. <Serif>It finds them.</Serif></>}
        body="Write a brief in plain English. LeadGod turns it plus your company profile into search queries, finds real businesses, removes duplicates and records where every lead came from."
        points={["OpenStreetMap is free. Paid sources show a cost estimate first and wait for your approval", "Provenance and discovery time on every lead", "Exploration mode proposes fresh queries when your briefs run dry"]}
        visual={<DashboardPreview />} />
      {/* 5. Signals */}
      <Feature flip eyebrow="Buying-signal intelligence" title={<>Evidence, <Serif>not guesses.</Serif></>}
        body="Public websites are checked for real gaps and moments: missing booking, no contact form, hiring, ads and technology gaps. Each signal links to its source and explains why it matters."
        points={["Evidence, source URL, date and confidence on every signal", "Nothing is invented or presented as verified when it isn't", "Signals shape the fit score and the first line of the email"]}
        visual={<SignalPanel />} />
      {/* 6. Enrichment */}
      <Feature eyebrow="Decision-maker enrichment" title={<>The right person, <Serif>with proof.</Serif></>}
        body="Owners, founders, directors and managers are taken from the company's own public pages. Up to two per company, each with a fit score, reasoning and a source."
        points={["No fabricated people, profiles or contact details", "MX checks and pattern analysis label addresses Verified, Risky, Guess or Invalid", "Only verified, deliverable addresses are eligible to send"]}
        visual={<EnrichPanel />} />
      {/* 7. Outreach */}
      <Feature flip eyebrow="Personalised outreach" title={<>Short emails a person <Serif>would write.</Serif></>}
        body="A three-step sequence per lead, built from the buying signals and the decision-maker's background. Edit anything, change the tone, delay or call to action, or regenerate."
        points={["No fake familiarity and no unsupported claims", "Review screen shows the lead, signals, fit, sender and schedule", "Nothing sends until you click “Create and Start Campaign”"]}
        visual={<EmailPanel />} />
      {/* 8. Replies */}
      <Feature eyebrow="AI reply management" title={<>One inbox. <Serif>Sorted for you.</Serif></>}
        body="Replies are threaded and classified: interested, meeting request, question, not interested, referral, out of office or unsubscribe. Suggested answers wait for your approval."
        points={["Unsubscribe replies suppress the address immediately", "Out-of-office replies pause the sequence automatically", "Legal, sensitive or ambiguous messages are escalated to you"]}
        visual={<ReplyPanel />} />
      {/* 9. Autopilot */}
      <Feature id="autopilot" dark flip eyebrow="Autopilot" title={<>Runs while you sleep. <span className="font-serif font-normal italic text-brand-400">Inside your limits.</span></>}
        body="Pick a schedule, a daily lead limit and a minimum fit score. Autopilot discovers, qualifies and prepares leads, and regenerates fresh copy right before sending."
        points={["Company master switch and manual approval mode", "Respects verification, suppression and sending limits", "Complete audit log and a daily digest"]}
        visual={<AutopilotPanel />} />
      {/* 10. Analytics */}
      <Feature id="analytics" eyebrow="Analytics" title={<>Numbers you can <Serif>trust.</Serif></>}
        body="Every chart is built from events actually stored in your database. Demo and simulated sends are excluded, so you never optimise against fake data."
        points={["Discovery trends and qualification rates", "Delivery, reply and positive-reply rates", "Campaign performance and company comparisons"]}
        visual={<AnalyticsPanel />} />

      {/* 11. Integrations */}
      <section className="pb-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Eyebrow>Integrations</Eyebrow>
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Plugs into <Serif>what you already use.</Serif></h2>
          </Reveal>
          <div className="mt-12 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            {[[MapPinned, "OpenStreetMap", "Free local-business discovery"], [Database, "Exa", "Paid web search, cost shown first"], [Sparkles, "OpenAI-compatible", "Any compatible model endpoint"], [Mail, "Gmail · Microsoft 365 · SMTP", "OAuth or app passwords, encrypted"]].map(([I, t, d], n) => {
              const Icon = I as typeof Mail;
              return (
                <Reveal key={t as string} delay={n * 60}>
                  <div className="h-full rounded-2xl border border-ink/10 bg-white p-6"><Icon className="h-6 w-6 text-brand" /><div className="mt-4 font-semibold">{t as string}</div><div className="mt-1 text-sm text-ink-3">{d as string}</div></div>
                </Reveal>
              );
            })}
          </div>
        </div>
      </section>

      {/* Principles */}
      <section className="border-y border-ink/10 bg-paper-2/50 py-20">
        <div className="mx-auto grid max-w-6xl gap-8 px-5 md:grid-cols-4">
          {[[ShieldCheck, "Approval first", "Nothing leaves without your click."], [Lock, "Secrets stay server-side", "Keys and mailbox credentials are encrypted."], [Gauge, "Real numbers only", "Demo data is labeled and never counted."], [Workflow, "Extensible", "Add providers behind clean interfaces."]].map(([I, t, d]) => {
            const Icon = I as typeof Lock;
            return <div key={t as string}><Icon className="h-5 w-5 text-brand" /><div className="mt-3 font-semibold">{t as string}</div><p className="mt-1 text-sm text-ink-3">{d as string}</p></div>;
          })}
        </div>
      </section>

      {/* Ways to find leads */}
      <section id="sources" className="scroll-mt-28 py-24">
        <div className="mx-auto max-w-6xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Eyebrow>Where leads come from</Eyebrow>
            <h2 className="text-4xl font-semibold leading-[1.05] tracking-tight sm:text-5xl">Fast when you want speed. <Serif>Fresh when you want truth.</Serif></h2>
            <p className="mx-auto mt-5 max-w-xl text-lg text-ink-3">Lead tools find companies in three different ways. Each trades speed against freshness. Here is what LeadGod includes.</p>
          </Reveal>
          <div className="mt-12 overflow-x-auto rounded-2xl border border-ink/10 bg-white shadow-soft">
            <table className="w-full min-w-[760px] border-collapse text-left text-sm">
              <caption className="sr-only">Comparison of three ways to find leads</caption>
              <thead><tr className="border-b border-ink/10 bg-paper-2/60 text-xs uppercase tracking-wide text-ink-3">
                <th scope="col" className="p-4 font-semibold">&nbsp;</th>
                <th scope="col" className="p-4 font-semibold">Live local crawl</th>
                <th scope="col" className="p-4 font-semibold">Live-web semantic search</th>
                <th scope="col" className="p-4 font-semibold">Pre-indexed database</th>
              </tr></thead>
              <tbody className="align-top text-ink-2 [&_td]:p-4 [&_th]:p-4 [&_tr]:border-b [&_tr]:border-ink/10 [&_tr:last-child]:border-0">
                <tr><th scope="row" className="font-medium text-ink">Data source</th><td>OpenStreetMap and Wikidata (open databases of millions of organisations), then each company&apos;s own website, read live</td><td>The open web through Exa</td><td>A large static B2B database</td></tr>
                <tr><th scope="row" className="font-medium text-ink">Filtering</th><td>Business signals found on the site: no online booking, no contact form, hiring, ads, no analytics, expansion</td><td>Plain-language descriptions of the target</td><td>Plain-English ICP plus firmographic filters such as revenue or tech stack</td></tr>
                <tr><th scope="row" className="font-medium text-ink">Speed vs freshness</th><td>Slower: about a minute per search. Always real-time.</td><td>Fast discovery across live pages</td><td>Instant lists, refreshed on a schedule (weeks)</td></tr>
                <tr className="bg-brand-50/60"><th scope="row" className="font-medium text-ink">In LeadGod</th>
                  <td><b className="text-brand-600">Included, free.</b> Four sites are checked at once to keep runs quick.</td>
                  <td><b className="text-brand-600">Included with an Exa key.</b> Cost is shown first and waits for your approval.</td>
                  <td><span className="font-medium text-ink-3">Not included.</span> LeadGod does not resell a database.</td></tr>
              </tbody>
            </table>
          </div>
          <p className="mt-6 text-center text-sm text-ink-3">Describe who you want in plain English (for example “dental clinics in Austin without online booking”) and LeadGod turns it into a search plus a signal filter. Every lead shows its source and when it was last checked.</p>
        </div>
      </section>

      {/* 12. Pricing */}
      <section id="pricing" className="py-24">
        <div className="mx-auto max-w-5xl px-5">
          <Reveal className="mx-auto max-w-2xl text-center">
            <Eyebrow>Pricing</Eyebrow>
            <h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Start free. <Serif>Own your data.</Serif></h2>
          </Reveal>
          <div className="mt-12 grid gap-4 md:grid-cols-2">
            <Reveal><div className="band h-full rounded-2xl border border-ink bg-ink p-8 text-paper shadow-lift">
              <div className="text-sm font-medium text-brand-400">Self-hosted</div>
              <div className="mt-2 flex items-baseline gap-1"><span className="text-5xl font-semibold tracking-tight">$0</span><span className="text-paper/60">forever</span></div>
              <ul className="mt-6 space-y-3 text-sm">{["Unlimited companies and briefs", "Runs on your computer with Docker or Node", "Bring your own API keys and mailboxes", "Full source access"].map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 text-brand-400" />{x}</li>)}</ul>
              <Link href={LINK_SIGN_UP} className="btn-fx mt-8 flex h-12 items-center justify-center rounded-xl bg-paper font-medium text-ink transition hover:bg-white active:scale-[.98]">Get started free</Link>
            </div></Reveal>
            <Reveal delay={100}><div className="h-full rounded-2xl border border-ink/10 bg-white p-8">
              <div className="text-sm font-medium text-brand">Hosted cloud</div>
              <div className="mt-2 flex items-baseline gap-1"><span className="font-serif text-5xl italic">Soon</span></div>
              <ul className="mt-6 space-y-3 text-sm text-ink-2">{["Managed Postgres, workers and backups", "Team seats and shared workspaces", "Priority email deliverability guidance", "Pricing announced at launch"].map((x) => <li key={x} className="flex gap-2"><Check className="mt-0.5 h-4 w-4 text-brand" />{x}</li>)}</ul>
              <Link href={LINK_SIGN_UP} className="btn-fx mt-8 flex h-12 items-center justify-center rounded-xl border border-ink/15 font-medium transition hover:border-brand hover:text-brand">Start self-hosted today</Link>
            </div></Reveal>
          </div>
        </div>
      </section>

      {/* 13. FAQ */}
      <section id="faq" className="pb-24">
        <div className="mx-auto max-w-3xl px-5">
          <Reveal className="text-center"><h2 className="text-4xl font-semibold tracking-tight sm:text-5xl">Questions, <Serif>answered.</Serif></h2></Reveal>
          <div className="mt-10 divide-y divide-ink/10 rounded-2xl border border-ink/10 bg-white">
            {faqs.map(([q, a]) => (
              <details key={q} className="group px-6 py-5">
                <summary className="flex cursor-pointer list-none items-center justify-between gap-4 text-[15px] font-medium [&::-webkit-details-marker]:hidden">{q}<span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-ink/5 text-lg leading-none transition group-open:rotate-45">+</span></summary>
                <p className="mt-3 text-[15px] leading-relaxed text-ink-3">{a}</p>
              </details>
            ))}
          </div>
        </div>
      </section>

      {/* 14. Final CTA */}
      <section className="px-5 pb-24">
        <Reveal>
          <div className="band relative mx-auto max-w-6xl overflow-hidden rounded-[2rem] bg-ink px-6 py-20 text-center text-paper">
            <div aria-hidden className="absolute left-1/2 top-0 h-72 w-[700px] -translate-x-1/2 rounded-full bg-[radial-gradient(closest-side,rgba(139,123,255,.45),transparent)]" />
            <h2 className="relative mx-auto max-w-3xl text-4xl font-semibold leading-[1.05] tracking-tight sm:text-6xl">Hire your AI sales team <span className="font-serif font-normal italic text-brand-400">today.</span></h2>
            <p className="relative mx-auto mt-5 max-w-xl text-lg text-paper/65">Set up in minutes. You approve every email.</p>
            <Magnetic className="relative mt-9 inline-block"><Link href={LINK_SIGN_UP} className="btn-fx btn-pulse inline-flex h-12 items-center gap-2 rounded-xl bg-paper px-7 font-medium text-ink transition hover:bg-white active:scale-[.97]">Find My Leads <ArrowRight className="btn-arrow h-4 w-4" /></Link></Magnetic>
          </div>
        </Reveal>
      </section>
    </>
  );
}
