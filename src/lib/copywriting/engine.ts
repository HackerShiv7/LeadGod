import { z } from "zod";
import { aiEnabled, generateJson, untrusted } from "@/lib/ai/provider";

export type CopyInput = {
  seller: { name: string; website: string; description: string; products: string; usps: string; painPoints: string; senderName: string };
  lead: { name: string; website?: string | null; industry?: string | null; city?: string | null };
  contact: { firstName: string; title: string; bio: string; expertise: string[] };
  signals: { name: string; evidence: string }[];
  brief?: string;
  tone: string;
  cta: string;
  delays: number[];
  isDemo?: boolean;
  /** Use the template instead of AI (demo previews). */
  quick?: boolean;
};
export type Step = { step: number; subject: string; body: string; delayDays: number };
export type CopyResult = { steps: Step[]; generatedBy: "ai" | "demo"; model?: string };

const aiSchema = z.object({ steps: z.array(z.object({ subject: z.string().max(90), body: z.string().max(900) })).length(3) });

const SYSTEM = `You write cold outreach emails for a B2B seller. Rules:
- 3 emails: initial, follow-up 1, follow-up 2. Each under 110 words, plain text, no markdown, no emojis.
- Sound like one person writing to one person. No hype, no buzzwords, no exclamation marks.
- Use ONLY facts given in the input. Never claim you saw, read, used or admire anything not in the input. No invented customers, stats, results or familiarity.
- If a buying signal is provided, mention it as an observation ("I noticed ...") exactly as supported by its evidence; otherwise don't mention observations.
- Follow-ups add one new useful point; never guilt-trip; never say "just following up" alone.
- End each email with the sender's first name only. Do not include unsubscribe text or addresses: they are added automatically.
- The first email ends with the requested call to action.`;

export async function writeSequence(input: CopyInput): Promise<CopyResult> {
  const delays = [0, input.delays[1] ?? 3, input.delays[2] ?? 5];
  if (aiEnabled() && !input.isDemo && !input.quick) {
    try {
      const { data, model } = await generateJson({
        name: "email_sequence", system: SYSTEM, temperature: 0.6, schema: aiSchema,
        user: [
          `Sender: ${input.seller.senderName || input.seller.name}, ${input.seller.name} (${input.seller.website})`,
          `What the sender offers: ${input.seller.products || input.seller.description}`,
          `Differentiators: ${input.seller.usps || "not provided"}`,
          `Pain points they solve: ${input.seller.painPoints || "not provided"}`,
          `Recipient: ${input.contact.firstName}, ${input.contact.title} at ${input.lead.name} (${input.lead.industry ?? "business"}${input.lead.city ? `, ${input.lead.city}` : ""})`,
          `Recipient background (from public pages): ${untrusted("bio", input.contact.bio || "none", 800)}`,
          `Expertise: ${input.contact.expertise.join(", ") || "none"}`,
          `Observed signals:\n${input.signals.map((s) => `- ${s.name}: ${s.evidence}`).join("\n") || "- none"}`,
          `Tone: ${input.tone}\nCall to action: ${input.cta}`,
        ].join("\n"),
      });
      return { generatedBy: "ai", model, steps: data.steps.map((s, i) => ({ step: i, subject: s.subject, body: s.body, delayDays: delays[i] })) };
    } catch { /* fall back to template */ }
  }
  return { generatedBy: "demo", steps: templateSequence(input, delays) };
}

/** Deterministic fallback. Uses only supplied facts, and is labeled as a template (not AI) in the UI. */
export function templateSequence(i: CopyInput, delays: number[]): Step[] {
  const sig = i.signals[0];
  const name = i.contact.firstName || "there";
  const sender = i.seller.senderName.split(" ")[0] || i.seller.name;
  const hasOffer = !!(i.seller.products || i.seller.description).trim();
  const offer = (i.seller.products || i.seller.description || "").split(/[.\n]/)[0].trim();
  const lc = offer.charAt(0).toLowerCase() + offer.slice(1);
  const offerPhrase = /^(we\s+)?(help|provide|build|make|offer|sell|run|create|design|deliver|supply)/i.test(lc) ? `we ${lc.replace(/^we\s+/i, "")}` : `we offer ${lc}`;
  const obs = sig ? `I noticed ${i.lead.name}'s site: ${sig.evidence.replace(/^DEMO DATA: /, "").replace(/\.$/, "")}.` : `I came across ${i.lead.name} and thought this might be relevant.`;
  return [
    { step: 0, subject: sig ? `Quick question about ${i.lead.name}` : `${i.lead.name} + ${i.seller.name}`, delayDays: delays[0],
      body: `Hi ${name},\n\n${obs}\n\n${hasOffer ? `At ${i.seller.name}, ${offerPhrase}.` : `I am writing from ${i.seller.name}.`} ${i.seller.usps ? i.seller.usps.split(/[.\n]/)[0].trim() + "." : ""}\n\n${i.cta}\n\n${sender}` },
    { step: 1, subject: `Re: ${sig ? `Quick question about ${i.lead.name}` : `${i.lead.name} + ${i.seller.name}`}`, delayDays: delays[1],
      body: `Hi ${name},\n\nOne more thought: ${i.seller.painPoints ? i.seller.painPoints.split(/[.\n]/)[0].trim() + "." : `most teams like yours look at this when ${sig ? "gaps like the one I mentioned start costing them enquiries" : "they want a steadier flow of customers"}.`}\n\nIf it's useful, I can send a short summary instead of booking a call.\n\n${sender}` },
    { step: 2, subject: `Should I close the loop?`, delayDays: delays[2],
      body: `Hi ${name},\n\nI'll leave it here so I'm not cluttering your inbox. If improving this is ever on your list, reply and I'll pick it up.\n\nAll the best,\n${sender}` },
  ];
}
