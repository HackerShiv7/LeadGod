/**
 * Turns a plain-English request into a structured search, without a model call (instant, free, deterministic).
 * "dental clinics in Austin, Texas without online booking" → industry, location and a signal filter.
 * Signal filters only narrow results using signals the engine really detects, with evidence.
 */
export type SignalType = "missing_online_booking" | "missing_contact_form" | "poor_website_experience" | "hiring" | "advertising" | "technology_gap" | "expansion" | "missing_services_info";

export const SIGNAL_LABELS: Record<SignalType, string> = {
  missing_online_booking: "No online booking", missing_contact_form: "No contact form", poor_website_experience: "Website basics missing", hiring: "Hiring",
  advertising: "Runs ads", technology_gap: "No analytics", expansion: "Expanding", missing_services_info: "No services page",
};

const SIGNAL_PHRASES: [SignalType, RegExp][] = [
  ["missing_online_booking", /\b(with(out)?|no|lack(ing)?|missing)\s+(an?\s+)?(online\s+)?(booking|scheduling|appointments?)(\s+(system|widget|tool))?\b/i],
  ["missing_contact_form", /\b(with(out)?|no|missing)\s+(an?\s+)?contact\s+form\b/i],
  ["poor_website_experience", /\b(outdated|poor|bad|weak|broken)\s+(web)?sites?\b|\bwith(out)?\s+(an?\s+)?(good\s+)?(web)?site\s+basics\b/i],
  ["hiring", /\b(that\s+(are|is)\s+)?(hiring|recruiting)\b|\bwith\s+(open\s+)?(jobs|roles|vacancies)\b/i],
  ["advertising", /\b(running|using|buying)\s+(paid\s+)?(ads|advertising)\b|\bthat\s+advertise\b/i],
  ["technology_gap", /\b(with)?no\s+analytics\b|\bwithout\s+analytics\b/i],
  ["expansion", /\bexpand(ing)?\b|\bopening\s+(a\s+)?new\b|\bnew\s+locations?\b/i],
  ["missing_services_info", /\bno\s+services\s+page\b/i],
];
// "without online booking" means the *absence* signal; "with booking" is not supported, so only absence phrases are mapped.
const NEGATIVE_ONLY: SignalType[] = ["missing_online_booking", "missing_contact_form", "missing_services_info", "technology_gap"];

export type PlainSearch = { industry: string; location: string; signals: SignalType[]; summary: string };

const singular = (w: string) => w.replace(/ies$/i, "y").replace(/(ch|sh|x|ss)es$/i, "$1").replace(/s$/i, "");

export function parseSearch(input: string): PlainSearch {
  let text = ` ${input.replace(/\s+/g, " ").trim()} `;
  const signals: SignalType[] = [];
  for (const [sig, re] of SIGNAL_PHRASES) {
    const m = text.match(re);
    if (!m) continue;
    if (NEGATIVE_ONLY.includes(sig) && /^\s*with\s/i.test(m[0])) continue; // "with online booking" is not a gap
    signals.push(sig);
    text = text.replace(re, " ");
  }
  text = text.replace(/^\s*(please\s+)?(find|show|get|list|search\s+for|look\s+for)(\s+me)?\s+/i, " ").replace(/\b(that|which|who)\s*$/i, " ");
  let location = "";
  const loc = text.match(/\s(?:in|near|around|within)\s+(.+?)\s*$/i);
  if (loc) { location = loc[1].replace(/\b(that|which|who|with|without)\b.*$/i, "").trim(); text = text.slice(0, loc.index); }
  const industry = text.replace(/\b(local|small|independent|the|some|all|a|an)\b/gi, " ").replace(/\s+/g, " ").trim().split(" ").map((w, i, a) => (i === a.length - 1 ? singular(w) : w)).join(" ");
  const summary = [industry || "businesses", location && `in ${location}`, ...signals.map((s) => SIGNAL_LABELS[s].toLowerCase())].filter(Boolean).join(" · ");
  return { industry, location, signals, summary };
}
