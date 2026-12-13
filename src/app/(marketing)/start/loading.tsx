const steps = ["Reading your website", "Researching your market", "Sharpening your ICP"];
export default function Loading() {
  return (
    <section className="mx-auto max-w-xl px-5 py-28 text-center" role="status" aria-live="polite">
      <h1 className="text-3xl font-semibold tracking-tight">The agents are working…</h1>
      <ul className="mt-8 space-y-3 text-left">
        {steps.map((s, i) => (
          <li key={s} className="flex items-center gap-3 rounded-xl border border-ink/10 bg-white/70 px-4 py-3 text-sm text-ink-2">
            <span className="h-2.5 w-2.5 animate-pulseDot rounded-full bg-brand" style={{ animationDelay: `${i * 300}ms` }} />{s}
          </li>
        ))}
      </ul>
      <p className="mt-6 text-sm text-ink-3">Only public pages are read. This takes up to a minute.</p>
    </section>
  );
}
