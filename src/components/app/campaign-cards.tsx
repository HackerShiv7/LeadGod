import { Briefcase, Building2, Check, GraduationCap, Handshake, Target, Users, type LucideIcon } from "lucide-react";
import { cn } from "@/lib/utils";

export type CampaignCard = {
  name: string; industry: string; offer: string; pain: string; criteria: string[]; examples: string[];
  estCompanies: number | null; share: number | null; findable: boolean; estimated: boolean;
  titles?: string[]; companySize?: string; avoid?: string[];
};

const ICONS: LucideIcon[] = [Users, GraduationCap, Building2, Handshake, Briefcase, Target];
const HUES = [265, 200, 150, 30, 330, 50];

export const compact = (n: number) => (n >= 1_000_000 ? `${(n / 1_000_000).toFixed(n >= 10_000_000 ? 0 : 1)}M` : n >= 1000 ? `${(n / 1000).toFixed(n >= 10_000 ? 0 : 1)}K` : String(n));

/**
 * The audiences as cards: a coloured graphic with an animated ring, the estimated size, the share of the market,
 * the pain and the criteria. Sizes are AI estimates and are labelled as such. Without an AI key no size is shown.
 */
export function CampaignCards({ list }: { list: CampaignCard[] }) {
  const anyEstimate = list.some((c) => c.estimated);
  return (
    <div className="mt-4">
      <ul className="grid gap-4 md:grid-cols-2 xl:grid-cols-3">
        {list.map((c, i) => {
          const Icon = ICONS[i % ICONS.length];
          const h = HUES[i % HUES.length];
          const share = c.share ?? 0;
          return (
            <li key={c.name} style={{ ["--h" as string]: h, animationDelay: `${i * 70}ms` }} className="cmp-card flex flex-col overflow-hidden rounded-2xl border border-line bg-raised/40">
              <div className="cmp-art relative h-28 overflow-hidden">
                <svg aria-hidden viewBox="0 0 200 112" className="absolute inset-0 h-full w-full">
                  <defs><pattern id={`dots-${i}`} width="12" height="12" patternUnits="userSpaceOnUse"><circle cx="2" cy="2" r="1" fill="currentColor" opacity=".35" /></pattern></defs>
                  <rect width="200" height="112" fill={`url(#dots-${i})`} className="text-fg" />
                  <g className="cmp-orbit" style={{ transformOrigin: "150px 56px" }}>
                    <circle cx="150" cy="56" r="44" fill="none" stroke="currentColor" strokeOpacity=".28" strokeDasharray="3 7" className="text-fg" />
                    <circle cx="150" cy="12" r="4" className="fill-[hsl(var(--h)_90%_70%)]" style={{ fill: `hsl(${h} 90% 70%)` }} />
                  </g>
                  <circle cx="150" cy="56" r="26" fill="none" stroke="currentColor" strokeOpacity=".2" className="text-fg" />
                </svg>
                <span className="absolute left-4 top-4 grid h-11 w-11 place-items-center rounded-xl text-white shadow-lg" style={{ background: `hsl(${h} 70% 52%)` }}><Icon className="h-5 w-5" /></span>
                <div className="absolute bottom-3 left-4">
                  {c.estCompanies != null ? (
                    <div className="leading-none"><span className="text-3xl font-semibold tracking-tight">{compact(c.estCompanies)}</span><span className="ml-1.5 text-xs text-muted">companies{c.estimated ? " (est.)" : ""}</span></div>
                  ) : <div className="text-xs text-muted">Size needs an AI estimate</div>}
                </div>
              </div>
              <div className="flex flex-1 flex-col gap-3 p-4 text-sm">
                <div>
                  <h3 className="font-semibold">{c.name}</h3>
                  {c.share != null && (
                    <div className="mt-2" title="Share of these audiences, by the estimated sizes">
                      <div className="h-1.5 overflow-hidden rounded-full bg-line"><div className="cmp-bar h-full origin-left rounded-full" style={{ width: `${Math.max(3, share)}%`, background: `hsl(${h} 80% 60%)`, animationDelay: `${i * 70 + 200}ms` }} /></div>
                      <div className="mt-1 text-xs text-muted">{share}% of your market</div>
                    </div>
                  )}
                </div>
                {c.offer && <p>{c.offer}</p>}
                {c.pain && <div><div className="text-xs font-medium uppercase tracking-wide text-muted">Pain</div><p className="mt-0.5 text-muted">{c.pain}</p></div>}
                {c.criteria.length > 0 && (
                  <div><div className="text-xs font-medium uppercase tracking-wide text-muted">Criteria</div>
                    <ul className="mt-1 space-y-1">{c.criteria.map((x) => <li key={x} className="flex items-start gap-2 text-muted"><Check className="mt-0.5 h-3.5 w-3.5 shrink-0" style={{ color: `hsl(${h} 80% 62%)` }} />{x}</li>)}</ul></div>
                )}
                {(c.companySize || (c.titles?.length ?? 0) > 0 || (c.avoid?.length ?? 0) > 0) && (
                  <div className="space-y-1 text-xs text-muted">
                    {c.companySize && <div><span className="font-medium uppercase tracking-wide">Company size</span> · {c.companySize}</div>}
                    {(c.titles?.length ?? 0) > 0 && <div><span className="font-medium uppercase tracking-wide">Reach</span> · {c.titles!.join(", ")}</div>}
                    {(c.avoid?.length ?? 0) > 0 && <div><span className="font-medium uppercase tracking-wide">Not a fit</span> · {c.avoid!.join(", ")}</div>}
                  </div>
                )}
                {c.examples.length > 0 && (
                  <div><div className="text-xs font-medium uppercase tracking-wide text-muted">Examples (AI-suggested, unverified)</div>
                    <div className="mt-1 flex flex-wrap gap-1.5">{c.examples.map((x) => <span key={x} className="rounded-full border border-line px-2 py-0.5 text-xs">{x}</span>)}</div></div>
                )}
                <div className="mt-auto pt-1"><span className={cn("inline-block rounded-full px-2 py-0.5 text-[11px]", c.findable ? "bg-ok/15 text-ok" : "bg-line text-muted")}>{c.findable ? "Searchable now in public listings" : "Not in public business listings"}</span></div>
              </div>
            </li>
          );
        })}
      </ul>
      {anyEstimate && <p className="mt-3 text-xs text-muted">Sizes and shares are the AI&apos;s estimates from your offer, not counts from a database. Example organisations are suggestions: check each one.</p>}
    </div>
  );
}
