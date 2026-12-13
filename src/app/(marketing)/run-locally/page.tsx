import type { Metadata } from "next";

export const metadata: Metadata = {
  title: "Run LeadGod locally",
  description: "LeadGod is a local-first app. This site is the public tour; run the app on your own machine from GitHub.",
};

const REPO = "https://github.com/HackerShiv7/LeadGod";

export default function RunLocallyPage() {
  return (
    <section className="mx-auto max-w-2xl px-5 py-20 sm:py-28">
      <h1 className="text-balance text-4xl font-semibold tracking-tight sm:text-5xl">Run LeadGod on your own machine</h1>
      <p className="mt-5 text-lg text-ink-2">
        This site is the public tour. The app itself needs a Node server, a local SQLite database and a background worker, so it is not hosted here. Your data and API keys stay on your computer.
      </p>
      <pre className="mt-8 overflow-x-auto rounded-xl bg-ink p-5 text-sm leading-relaxed text-paper">{`git clone ${REPO}.git
cd LeadGod
npm install
cp .env.example .env
npm run setup
npm run dev      # http://localhost:3000
npm run worker   # in a second terminal`}</pre>
      <p className="mt-6 text-ink-2">Docker works too: <code>docker compose up --build</code>.</p>
      <div className="mt-8 flex flex-col gap-3 sm:flex-row">
        <a href={REPO} className="inline-flex h-12 items-center justify-center rounded-xl bg-ink px-6 font-medium text-paper transition hover:bg-brand">View on GitHub</a>
        <a href={`${REPO}#readme`} className="inline-flex h-12 items-center justify-center rounded-xl border border-ink/15 px-6 font-medium transition hover:border-brand">Read the README</a>
      </div>
    </section>
  );
}
