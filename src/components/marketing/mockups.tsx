import { Check, Mail, Sparkles, Search, Radar, UserRound, ShieldCheck, Clock, Reply, Zap, MapPin } from "lucide-react";
import { cn } from "@/lib/utils";

/** All mock panels are illustrative marketing artwork, labeled as sample data. */
export const Sample = () => <span className="rounded-full bg-ink/5 px-2 py-0.5 text-[10px] font-medium uppercase tracking-wide text-ink-3">Sample</span>;

const Window = ({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) => (
  <div className={cn("overflow-hidden rounded-2xl border border-ink/10 bg-white shadow-lift", className)}>
    <div className="flex items-center gap-1.5 border-b border-ink/10 bg-paper-2/60 px-4 py-2.5">
      <i className="h-2.5 w-2.5 rounded-full bg-ink/15" /><i className="h-2.5 w-2.5 rounded-full bg-ink/15" /><i className="h-2.5 w-2.5 rounded-full bg-ink/15" />
      <span className="ml-3 truncate text-[11px] text-ink-3">{title}</span>
      <span className="ml-auto"><Sample /></span>
    </div>
    {children}
  </div>
);

const Chip = ({ children, tone = "n" }: { children: React.ReactNode; tone?: "n" | "g" | "a" | "v" | "r" }) => (
  <span className={cn("inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 text-[10.5px] font-medium", {
    "bg-ink/5 text-ink-2": tone === "n", "bg-emerald-100 text-emerald-800": tone === "g", "bg-amber-100 text-amber-800": tone === "a", "bg-brand-100 text-brand-600": tone === "v", "bg-rose-100 text-rose-800": tone === "r" })}>{children}</span>
);

const leads = [
  { n: "Riverside Dental", loc: "Austin, US", s: 9, sig: "No online booking", st: "Verified", t: "g" as const },
  { n: "Maple & Pine Smiles", loc: "Denver, US", s: 8, sig: "Hiring front desk", st: "Verified", t: "g" as const },
  { n: "Harbor Family Dentistry", loc: "Tampa, US", s: 7, sig: "No contact form", st: "Risky", t: "a" as const },
  { n: "Northgate Orthodontics", loc: "Seattle, US", s: 7, sig: "Slow mobile site", st: "Guess", t: "n" as const },
];

export function DashboardPreview({ className }: { className?: string }) {
  return (
    <Window title="app / Overview" className={className}>
      <div className="grid grid-cols-[150px_1fr] text-ink max-sm:grid-cols-1">
        <aside className="hidden border-r border-ink/10 bg-ink p-3 text-[11px] text-paper/70 sm:block">
          {["Overview", "Companies", "Lead Briefs", "Discovery", "Leads", "Campaigns", "Conversations", "Autopilot", "Analytics"].map((x, i) => (
            <div key={x} className={cn("mb-0.5 rounded-md px-2.5 py-1.5", i === 0 && "bg-white/10 text-white")}>{x}</div>
          ))}
        </aside>
        <div className="space-y-3 bg-paper/60 p-4">
          <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
            {[["Discovered", "248"], ["Qualified", "96"], ["Awaiting approval", "14"], ["Positive replies", "9"]].map(([k, v]) => (
              <div key={k} className="rounded-lg border border-ink/10 bg-white p-2.5"><div className="text-[10px] text-ink-3">{k}</div><div className="tnum text-lg font-semibold">{v}</div></div>
            ))}
          </div>
          <div className="rounded-lg border border-ink/10 bg-white">
            <div className="flex items-center justify-between border-b border-ink/10 px-3 py-2 text-[11px] font-medium">Top leads <Chip tone="v"><Sparkles className="h-3 w-3" />Brief: Dental, no booking</Chip></div>
            {leads.map((l) => (
              <div key={l.n} className="grid grid-cols-[1fr_auto] items-center gap-2 border-b border-ink/5 px-3 py-2 last:border-0 sm:grid-cols-[1.4fr_1fr_auto_auto]">
                <div><div className="text-xs font-medium">{l.n}</div><div className="flex items-center gap-1 text-[10px] text-ink-3"><MapPin className="h-3 w-3" />{l.loc}</div></div>
                <div className="hidden sm:block"><Chip>{l.sig}</Chip></div>
                <Chip tone={l.t}>{l.st}</Chip>
                <div className="flex w-14 items-center gap-1"><div className="h-1.5 flex-1 rounded bg-ink/10"><div className="h-full rounded bg-brand" style={{ width: `${l.s * 10}%` }} /></div><span className="tnum text-[10px]">{l.s}</span></div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </Window>
  );
}

export function SignalPanel() {
  const rows = [
    { i: Search, n: "No online booking found", e: "Checked /, /contact, /appointments: only a phone number and a PDF form.", c: 0.9 },
    { i: Radar, n: "Hiring: front-desk coordinator", e: "Open role on careers page, posted this month.", c: 0.85 },
    { i: Zap, n: "Running search ads", e: "Ad pixel detected on landing page.", c: 0.7 },
  ];
  return (
    <Window title="Buying signals · riversidedental.example">
      <div className="space-y-2 p-4">
        {rows.map((r) => (
          <div key={r.n} className="rounded-xl border border-ink/10 p-3">
            <div className="flex items-center gap-2 text-xs font-semibold"><r.i className="h-3.5 w-3.5 text-brand" />{r.n}<span className="ml-auto text-[10px] font-normal text-ink-3">confidence {Math.round(r.c * 100)}%</span></div>
            <p className="mt-1 text-[11px] leading-relaxed text-ink-3">{r.e}</p>
          </div>
        ))}
        <p className="text-[10px] text-ink-4">Every signal carries evidence, a source URL and a date. Nothing is guessed.</p>
      </div>
    </Window>
  );
}

export function EnrichPanel() {
  return (
    <Window title="Decision-makers (max 2 per company)">
      <div className="space-y-2 p-4">
        {[["Dr. A. Rivera", "Owner & Principal Dentist", 9, "Practice site /about"], ["J. Okafor", "Practice Manager", 8, "Practice site /team"]].map(([n, t, s, src]) => (
          <div key={n as string} className="flex items-center gap-3 rounded-xl border border-ink/10 p-3">
            <div className="grid h-9 w-9 place-items-center rounded-full bg-brand-100 text-brand-600"><UserRound className="h-4 w-4" /></div>
            <div className="min-w-0 flex-1"><div className="truncate text-xs font-semibold">{n}</div><div className="truncate text-[11px] text-ink-3">{t} · source: {src}</div></div>
            <div className="text-right"><div className="tnum text-sm font-semibold">{s}/10</div><div className="text-[10px] text-ink-3">fit</div></div>
          </div>
        ))}
        <div className="flex items-center gap-2 rounded-xl bg-emerald-50 px-3 py-2 text-[11px] text-emerald-800"><ShieldCheck className="h-3.5 w-3.5" />MX records valid · pattern confirmed on the practice site</div>
      </div>
    </Window>
  );
}

export function EmailPanel() {
  return (
    <Window title="Campaign review · step 1 of 3">
      <div className="space-y-3 p-4 text-xs">
        <div className="flex flex-wrap gap-1.5"><Chip tone="g"><Check className="h-3 w-3" />Verified</Chip><Chip>Fit 9/10</Chip><Chip tone="v">Signal: no online booking</Chip></div>
        <div className="rounded-xl border border-ink/10 p-3">
          <div className="text-[11px] text-ink-3">Subject</div><div className="font-semibold">Booking at Riverside Dental</div>
          <div className="mt-3 space-y-2 leading-relaxed text-ink-2"><p>Hi Dr. Rivera, I noticed patients can only book by phone or the PDF form on your site.</p><p>We help practices add simple online booking without replacing their current software. Worth a 15-minute call next week?</p></div>
        </div>
        <div className="flex items-center justify-between gap-2">
          <span className="text-[11px] text-ink-3">Nothing sends until you approve.</span>
          <span className="rounded-lg bg-ink px-3 py-2 text-[11px] font-medium text-paper">Create and Start Campaign</span>
        </div>
      </div>
    </Window>
  );
}

export function ReplyPanel() {
  const r = [["Interested", "g", "Sounds useful. Can you send pricing?"], ["Meeting request", "v", "Tuesday 2pm works for a call."], ["Out of office", "n", "Back on the 14th. Auto-paused."], ["Unsubscribe", "r", "Please remove me. Suppressed instantly."]] as const;
  return (
    <Window title="Conversations">
      <div className="divide-y divide-ink/5 p-1">
        {r.map(([c, t, m]) => (
          <div key={c} className="flex items-center gap-3 px-3 py-2.5"><Reply className="h-3.5 w-3.5 text-ink-4" /><div className="min-w-0 flex-1 truncate text-xs text-ink-2">{m}</div><Chip tone={t}>{c}</Chip></div>
        ))}
      </div>
      <div className="m-3 rounded-xl border border-dashed border-brand/40 bg-brand-50 p-3 text-[11px] text-ink-2"><Sparkles className="mr-1 inline h-3 w-3 text-brand" />Draft reply ready. <b>Waiting for your approval.</b> Legal or sensitive replies are escalated, never auto-answered.</div>
    </Window>
  );
}

export function AutopilotPanel() {
  return (
    <div className="rounded-2xl border border-white/10 bg-white/[.04] p-5 text-paper">
      <div className="flex items-center justify-between"><div className="text-sm font-semibold">Autopilot</div><span className="flex h-5 w-9 items-center rounded-full bg-brand p-0.5"><i className="ml-auto h-4 w-4 rounded-full bg-white" /></span></div>
      <dl className="mt-4 space-y-2.5 text-xs">
        {[["Runs daily", "10:00 AM ET"], ["Daily lead limit", "5"], ["Minimum fit score", "7 / 10"], ["Fresh-copy regeneration", "On"], ["Approval", "Manual"]].map(([k, v]) => (
          <div key={k} className="flex justify-between border-b border-white/10 pb-2"><dt className="text-paper/60">{k}</dt><dd className="font-medium">{v}</dd></div>
        ))}
      </dl>
      <div className="mt-4 flex items-center gap-2 text-[11px] text-paper/60"><Clock className="h-3.5 w-3.5" />Respects suppression, verification and sending limits. Every action is audit-logged.</div>
    </div>
  );
}

export function AnalyticsPanel() {
  const pts = [12, 18, 14, 26, 22, 34, 31, 44, 40, 52];
  const w = 300, h = 90;
  const d = pts.map((p, i) => `${i ? "L" : "M"}${(i / (pts.length - 1)) * w},${h - (p / 56) * h}`).join(" ");
  return (
    <Window title="Analytics · only real stored events">
      <div className="p-4">
        <div className="grid grid-cols-3 gap-2 text-center">
          {[["Delivered", "98%"], ["Reply rate", "11%"], ["Positive", "4%"]].map(([k, v]) => (
            <div key={k} className="rounded-lg bg-paper-2/60 p-2"><div className="tnum text-base font-semibold">{v}</div><div className="text-[10px] text-ink-3">{k}</div></div>
          ))}
        </div>
        <svg viewBox={`0 0 ${w} ${h + 6}`} className="mt-3 w-full" role="img" aria-label="Sample discovery trend line">
          <defs><linearGradient id="g" x1="0" x2="0" y1="0" y2="1"><stop offset="0" stopColor="#5B47F5" stopOpacity=".25" /><stop offset="1" stopColor="#5B47F5" stopOpacity="0" /></linearGradient></defs>
          <path d={`${d} L${w},${h} L0,${h} Z`} fill="url(#g)" /><path d={d} fill="none" stroke="#5B47F5" strokeWidth="2" strokeLinejoin="round" />
        </svg>
      </div>
    </Window>
  );
}

export { Mail };
