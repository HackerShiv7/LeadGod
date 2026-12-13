import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";
import { REPLY_CLASSES, type ReplyClass } from "@/lib/db/schema";

export type Classification = { cls: ReplyClass; confidence: number; by: "rules" | "ai"; sensitive: boolean; sensitiveReason: string | null };

const OOO = /(out of (the )?office|automatic reply|auto-?reply|on (annual )?leave|on vacation|away from (my )?(desk|email)|will (be )?(back|return)|limited access to email)/i;
const UNSUB = /(unsubscribe|remove me|take me off|stop (emailing|contacting|sending)|do not (contact|email)|don'?t (contact|email) me|opt[- ]?out)/i;
const NOT_INT = /(not interested|no thanks|no thank you|not a (good )?fit|not looking|we('| a)re all set|already (have|use|work)|please don'?t|not at this time|pass on this)/i;
const MEETING = /(let'?s (talk|chat|schedule|set up|meet)|book a (call|time)|available (on|at|tomorrow|next)|works for me|send (me )?(a )?(calendar|invite)|how about (monday|tuesday|wednesday|thursday|friday|\d)|call (me|us) (at|on)|\d{1,2}(:\d\d)?\s?(am|pm))/i;
const REFERRAL = /(talk to|speak (to|with)|contact|reach out to|forward(ed)? (this )?to|cc'?d?|looping in|you should (email|contact))\s+[a-z]/i;
const INTERESTED = /(interested|sounds (good|great|useful|interesting)|tell me more|send (me )?(more )?(info|details|pricing|a proposal)|how much|what does it cost|pricing|curious)/i;
const QUESTION = /\?/;

/** Words that mean a human must handle this: the AI never answers these. */
const SENSITIVE: [RegExp, string][] = [
  [/(lawyer|attorney|legal action|sue |lawsuit|cease and desist|gdpr|ccpa|data protection|subject access|violation|complain(t)? to)/i, "Legal or compliance language"],
  [/(spam|harass|report(ing)? you|blacklist|abuse|scam|fraud)/i, "Spam/abuse complaint"],
  [/(refund|invoice|contract|nda|price (is|was)|discount|negotiat|terms and conditions)/i, "Commercial terms"],
  [/(angry|furious|unacceptable|outrageous|disgust|stop immediately|how did you get my)/i, "Hostile tone or data-source question"],
];

export function classifyByRules(subject: string, body: string): Classification {
  const text = `${subject}\n${body}`.slice(0, 4000);
  const first = body.split(/\n>|\nOn .* wrote:/)[0] ?? body; // ignore quoted history
  const sens = SENSITIVE.find(([re]) => re.test(first));
  const base = { sensitive: Boolean(sens), sensitiveReason: sens?.[1] ?? null, by: "rules" as const };
  if (OOO.test(text)) return { ...base, cls: "out_of_office", confidence: 0.9, sensitive: false, sensitiveReason: null };
  if (UNSUB.test(first)) return { ...base, cls: "unsubscribe", confidence: 0.95, sensitive: false, sensitiveReason: null };
  if (NOT_INT.test(first)) return { ...base, cls: "not_interested", confidence: 0.85 };
  if (MEETING.test(first)) return { ...base, cls: "meeting_request", confidence: 0.75 };
  if (REFERRAL.test(first)) return { ...base, cls: "referral", confidence: 0.6 };
  if (INTERESTED.test(first)) return { ...base, cls: "interested", confidence: 0.75 };
  if (QUESTION.test(first)) return { ...base, cls: "question", confidence: 0.65 };
  return { ...base, cls: "other", confidence: 0.4 };
}

const aiSchema = z.object({ classification: z.enum(REPLY_CLASSES), confidence: z.number().min(0).max(1), sensitive: z.boolean(), sensitiveReason: z.string() });

/** Rules decide the safety-critical classes; AI only refines low-confidence ones. */
export async function classifyReply(subject: string, body: string): Promise<Classification> {
  const rules = classifyByRules(subject, body);
  if (!aiEnabled() || rules.confidence >= 0.85 || rules.cls === "unsubscribe" || rules.cls === "out_of_office") return rules;
  try {
    const { data } = await generateJson({
      name: "reply_class", temperature: 0,
      system: `Classify a reply to a cold sales email into one of: ${REPLY_CLASSES.join(", ")}. Mark sensitive=true for anything legal, compliance, complaint, hostile, pricing/contract negotiation or otherwise risky.`,
      user: untrusted("reply", `Subject: ${subject}\n\n${body}`, 4000), schema: aiSchema,
    });
    return { cls: data.classification, confidence: data.confidence, by: "ai", sensitive: rules.sensitive || data.sensitive, sensitiveReason: rules.sensitiveReason ?? (data.sensitive ? data.sensitiveReason : null) };
  } catch {
    return rules;
  }
}

/**
 * Suggested reply. Only offered for non-sensitive, clearly-understood replies.
 * Always a draft: a human approves before anything is sent.
 */
export function suggestDraft(c: Classification, first: string, sender: string, cta: string): string | null {
  if (c.sensitive) return null;
  const hi = `Hi ${first || "there"},\n\n`;
  const sig = `\n\nThanks,\n${sender}`;
  switch (c.cls) {
    case "interested": return `${hi}Thanks for getting back to me. Happy to share more. ${cta}${sig}`;
    case "meeting_request": return `${hi}Great, thanks. Please send over the time that suits you best and I'll confirm it with a calendar invite.${sig}`;
    case "question": return c.confidence >= 0.6 ? `${hi}Good question. [Add your answer here before sending.]${sig}` : null;
    case "referral": return `${hi}Thank you for pointing me in the right direction. I'll reach out to them and mention your name only if you're comfortable with that.${sig}`;
    case "not_interested": return `${hi}Understood, and thanks for letting me know. I won't follow up again.${sig}`;
    default: return null; // out_of_office, unsubscribe (handled automatically), other (human)
  }
}

export function parseReturnDate(body: string): Date | null {
  const m = body.match(/(?:back|return(?:ing)?|returns?)\s+(?:on\s+)?(?:(?:mon|tues?|wed(?:nes)?|thur?s?|fri|sat|sun)[a-z]*,?\s+)?(\w+\s+\d{1,2}(?:st|nd|rd|th)?(?:,?\s+\d{4})?|\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?)/i);
  if (!m) return null;
  const d = new Date(m[1].replace(/(st|nd|rd|th)/, ""));
  return Number.isNaN(d.getTime()) || d.getTime() < Date.now() - 86_400_000 ? null : d;
}
