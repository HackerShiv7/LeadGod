import * as cheerio from "cheerio";
import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import type { SiteSnapshot } from "@/lib/signals/engine";

export type FoundContact = {
  fullName: string; firstName: string; lastName: string; title: string; seniority: string;
  bio: string; links: string[]; expertise: string[]; businessContext: string;
  contactSource: string; sourceUrl: string; confidence: number; publishedEmail: string | null;
  fitScore: number; fitReasoning: string; generatedBy: "ai" | "heuristic";
};

const TITLE = /\b(owner|co-?owner|founder|co-?founder|ceo|chief executive|president|principal|managing (director|partner|dentist)|director|partner|practice manager|office manager|general manager|operations manager|manager|head of [a-z ]+|chief [a-z]+ officer|dentist|doctor|dr\.)\b/i;
const NAME = /\b(?:Dr\.?\s+)?[A-Z][a-z]{1,15}(?:\s+[A-Z]\.?)?(?:\s+(?:de|del|della|la|van|von|da|di|le|mc|mac)(?=\s+[A-Z]))*\s+[A-Z][a-zA-Z'’-]{1,20}(?:\s+[A-Z][a-zA-Z'’-]{2,20})?\b/;
const NOT_NAMES = /^(contact|about|our|the|meet|team|book|call|home|read|view|learn|get|new|all|dental|family|open|follow|privacy|terms|sign|log|cookie)/i;
/** Words that appear in business copy and titles but are never part of a person's name. */
const NON_NAME_WORDS = new Set(`patient patients care manager managers director directors owner owners founder office practice services service contact appointment appointments new our meet staff front desk hygienist assistant assistants smile smiles health healthcare clinic center centre dentistry dental orthodontics orthodontist emergency insurance financing request schedule call today learn more about location locations hours monday tuesday wednesday thursday friday saturday sunday general cosmetic pediatric family team members member chief executive officer president partner partners principal managing head operations customer support sales marketing business company group associates associate specialist specialists doctor doctors dentist dentists book online visit welcome home blog news reviews testimonials gallery careers privacy policy terms conditions copyright reserved rights austin texas street suite what kind of does have how why when where who which`.split(/\s+/));
const looksLikeName = (n: string) => {
  const toks = n.replace(/^Dr\.?\s+/i, '').split(/\s+/).filter((t) => !/^(de|del|della|la|van|von|da|di|le|mc|mac)$/.test(t));
  return toks.length >= 2 && toks.length <= 4 && toks.every((t) => !NON_NAME_WORDS.has(t.toLowerCase().replace(/[.,]/g, '')) && /^[A-Z][a-zA-Z'’-]*\.?$/.test(t));
};

export const seniorityOf = (t: string) =>
  /owner|founder|ceo|chief executive|president|principal|managing/i.test(t) ? "owner" : /director|partner|head of|chief/i.test(t) ? "director" : /manager/i.test(t) ? "manager" : "other";
const SENIORITY_SCORE: Record<string, number> = { owner: 9, director: 8, manager: 7, other: 5 };

export function splitName(full: string) {
  const parts = full.replace(/^Dr\.?\s+/i, "").trim().split(/\s+/);
  return { first: parts[0] ?? "", last: parts.slice(1).join(" ") };
}

function jsonLdPeople(html: string): { name: string; title: string; url?: string }[] {
  const $ = cheerio.load(html);
  const found: { name: string; title: string; url?: string }[] = [];
  $('script[type="application/ld+json"]').each((_, s) => {
    try {
      const walk = (n: unknown) => {
        if (!n || typeof n !== "object") return;
        const o = n as Record<string, unknown>;
        if (o["@type"] === "Person" && typeof o.name === "string") found.push({ name: o.name, title: String(o.jobTitle ?? ""), url: typeof o.url === "string" ? o.url : undefined });
        for (const k of ["founder", "employee", "member", "author", "@graph"]) {
          const v = o[k];
          (Array.isArray(v) ? v : v ? [v] : []).forEach(walk);
        }
      };
      walk(JSON.parse($(s).text()));
    } catch { /* ignore malformed JSON-LD */ }
  });
  return found;
}

/** Heuristic extraction: name + title pairs on About/Team/Contact pages. */
export function extractPeopleHeuristic(snap: SiteSnapshot): Omit<FoundContact, "fitScore" | "fitReasoning" | "generatedBy">[] {
  const out: ReturnType<typeof extractPeopleHeuristic> = [];
  const seen = new Set<string>();
  const pages = [...snap.pages, ...(snap.home ? [snap.home] : [])];
  for (const p of pages) {
    const $ = cheerio.load(p.html);
    const emails = new Set<string>();
    $('a[href^="mailto:"]').each((_, a) => { emails.add(($(a).attr("href") ?? "").replace(/^mailto:/i, "").split("?")[0].toLowerCase()); });

    const push = (name: string, title: string, bio: string, conf: number, _url: string) => {
      const clean = name.replace(/\s+/g, " ").trim();
      if (!clean || NOT_NAMES.test(clean) || !looksLikeName(clean) || seen.has(clean.toLowerCase())) return;
      seen.add(clean.toLowerCase());
      const { first, last } = splitName(clean);
      const mail = [...emails].find((e) => first && e.includes(first.toLowerCase()) && (!last || e.includes(last.toLowerCase().slice(0, 4)) || e.startsWith(first[0].toLowerCase())));
      out.push({ fullName: clean, firstName: first, lastName: last, title: title.replace(/\s*[-–|]\s*(read more|view bio|learn more|meet .*)$/i, '').trim().slice(0, 60), seniority: seniorityOf(title),
        bio: bio.slice(0, 500), links: [], expertise: [], businessContext: "", contactSource: `Company website (${new URL(p.finalUrl).pathname || "/"})`,
        sourceUrl: p.finalUrl, confidence: conf, publishedEmail: mail ?? null });
    };

    for (const j of jsonLdPeople(p.html)) if (j.title && TITLE.test(j.title)) push(j.name, j.title, "", 0.85, p.finalUrl);

    $("h1,h2,h3,h4,h5,strong,b,p,li,figcaption,div").each((_, el) => {
      const $el = $(el);
      if ($el.children("div,section,ul,table,h1,h2,h3,h4,h5,h6,p,li").length) return; // leaf blocks only, so neighbouring elements never merge into one string
      const text = $el.text().replace(/\s+/g, " ").trim();
      if (text.length < 6 || text.length > 160) return;
      if (/[?!]/.test(text)) return; // headings and sentences are not name lines
      const t = text.match(TITLE);
      const n = text.match(NAME);
      if (t && n && !NOT_NAMES.test(n[0])) {
        const bio = $el.next("p").text().trim() || $el.parent().find("p").first().text().trim();
        push(n[0], text.replace(n[0], "").replace(/^[\s,–—|:-]+|[\s,–—|:-]+$/g, "") || t[0], bio, 0.6, p.finalUrl);
      } else if (n && !t && /h[2-5]|strong|b/i.test(el.tagName)) {
        const sib = $el.next().text().replace(/\s+/g, " ").trim();
        if (sib.length < 80 && TITLE.test(sib)) push(n[0], sib, $el.nextAll("p").first().text().trim(), 0.6, p.finalUrl);
      }
    });
  }
  return out.sort((a, b) => (SENIORITY_SCORE[b.seniority] - SENIORITY_SCORE[a.seniority]) || b.confidence - a.confidence);
}

const aiSchema = z.object({
  contacts: z.array(z.object({
    fullName: z.string(), title: z.string(), bio: z.string(), expertise: z.array(z.string()).max(5),
    businessContext: z.string(), evidenceQuote: z.string(), fitScore: z.number().int().min(1).max(10), fitReasoning: z.string(),
  })).max(2),
});

/** Pick up to two decision-makers and score fit. AI when available, heuristics otherwise. */
export async function enrichContacts(opts: {
  snap: SiteSnapshot; companyName: string; sellerContext: string; signals: string[]; maxContacts?: number;
  /** Skip the AI read (demo previews): the free models are often rate-limited and each failure costs a minute or more. */
  quick?: boolean;
}): Promise<FoundContact[]> {
  const max = opts.maxContacts ?? 2;
  const heur = extractPeopleHeuristic(opts.snap);
  const score = (c: (typeof heur)[number]) => {
    const base = SENIORITY_SCORE[c.seniority] ?? 5;
    const bump = Math.min(1, opts.signals.length * 0.34);
    return { fit: Math.max(1, Math.min(10, Math.round(base + bump - (c.confidence < 0.7 ? 1 : 0)))),
      why: `Heuristic score: ${c.seniority} role (“${c.title || "title not stated"}”) taken from ${c.contactSource}; ${opts.signals.length} buying signal(s) found; name/title extracted automatically (confidence ${Math.round(c.confidence * 100)}%), so verify before sending.` };
  };
  const fallback = () => heur.slice(0, max).map((c) => { const s = score(c); return { ...c, fitScore: s.fit, fitReasoning: s.why, generatedBy: "heuristic" as const }; });

  if (opts.quick || !aiEnabled() || !opts.snap.home) return fallback();
  const text = [...opts.snap.pages, opts.snap.home].map((p) => cheerio.load(p.html)("body").text().replace(/\s+/g, " ").slice(0, 2500)).join("\n---\n");
  try {
    const { data } = await generateJson({
      name: "decision_makers",
      system: "Identify up to two decision-makers (owner, founder, CEO, director, manager) named in the provided website text. Only use people explicitly named there. `evidenceQuote` must be a short verbatim quote from the text that shows the person and their role. Do not guess or add anyone. Score fit 1-10 for the seller's offer and explain.",
      user: `Seller: ${opts.sellerContext}\nTarget company: ${opts.companyName}\nSignals: ${opts.signals.join("; ") || "none"}\n\n${untrusted("company website", text, 9000)}`,
      schema: aiSchema,
    });
    const verified = data.contacts.filter((c) => text.toLowerCase().includes(c.fullName.toLowerCase().replace(/^dr\.?\s+/, "")));
    if (!verified.length) return fallback();
    return verified.slice(0, max).map((c) => {
      const { first, last } = splitName(c.fullName);
      const match = heur.find((h) => h.fullName.toLowerCase() === c.fullName.toLowerCase());
      return { fullName: c.fullName, firstName: first, lastName: last, title: c.title, seniority: seniorityOf(c.title), bio: c.bio, links: [],
        expertise: c.expertise, businessContext: c.businessContext, contactSource: "Company website (AI-read)", sourceUrl: match?.sourceUrl ?? opts.snap.home!.finalUrl,
        confidence: 0.75, publishedEmail: match?.publishedEmail ?? null, fitScore: c.fitScore, fitReasoning: `${c.fitReasoning} Evidence: “${c.evidenceQuote.slice(0, 160)}”`, generatedBy: "ai" as const };
    });
  } catch {
    return fallback();
  }
}

/** Company-level fit from signals when no contact is found. */
export function companyFit(signalCount: number, hasContact: boolean, maxSignalConfidence: number) {
  const score = Math.max(1, Math.min(10, 3 + signalCount * 1.5 + (hasContact ? 2 : 0) + (maxSignalConfidence > 0.7 ? 1 : 0)));
  return Math.round(score);
}
