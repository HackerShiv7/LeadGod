import { shortOffer } from "./offer";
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

const aiSchema = z.object({ steps: z.array(z.object({ subject: z.string().max(90), body: z.string().max(2400) })).length(3) });

const SYSTEM = `You write cold outreach emails for a B2B seller. Rules:
- 3 emails: initial, follow-up 1, follow-up 2. Each 200 to 260 words, plain text, no markdown, no emojis. Short paragraphs, and a short "- " list of what the reader gets.
- Make it engaging: open with the reader's situation, explain the offer and why it matters to them, make replying easy. Never pad or repeat to reach the length.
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
  // A missing widget on their website is a note for us, not an opening line: only things they actually have or do are mentioned.
  const sig = i.signals.find((s) => !/^(DEMO DATA: )?(no|missing)\b/i.test(s.evidence));
  const name = i.contact.firstName || "there";
  const sender = i.seller.senderName.split(" ")[0] || i.seller.name;
  const hasOffer = !!(i.seller.products || i.seller.description).trim();
  const offer = shortOffer(i.seller.products || i.seller.description || "");
  const lc = offer.charAt(0).toLowerCase() + offer.slice(1);
  const offerPhrase = /^(we\s+)?(help|provide|build|make|offer|sell|run|create|design|deliver|supply)/i.test(lc) ? `we ${lc.replace(/^we\s+/i, "")}` : `we offer ${lc}`;
  const obs = sig ? `I noticed ${i.lead.name}'s site: ${sig.evidence.replace(/^DEMO DATA: /, "").replace(/\.$/, "")}.` : `I came across ${i.lead.name} and thought this might be relevant.`;
  const usp = shortOffer(i.seller.usps);
  const pain = i.seller.painPoints.split(/[.\n]/)[0].trim();
  const about = hasOffer ? `At ${i.seller.name}, ${offerPhrase}.` : `I am writing from ${i.seller.name}.`;
  const hi = name.length > 1 ? name : "there";
  const subject = sig ? `Quick question about ${i.lead.name}` : `An idea for ${i.lead.name}`;
  return [
    { step: 0, subject, delayDays: delays[0],
      body: `Hi ${hi},\n\n${obs} I know your inbox is busy, so I will explain clearly why I am writing and let you decide whether it is worth a reply.\n\n${about}${usp ? ` ${usp}.` : ""}\n\n${pain ? `The problem we are asked about most is this: ${pain}.` : "Most organisations we speak with want the same few things: less time lost on routine work, fewer surprises and someone dependable to call."} If any of that sounds familiar at ${i.lead.name}, a short conversation could be useful.\n\nHere is what you would get from that conversation:\n\n- A few focused questions about how you handle this today, so that any advice fits your situation\n- A plain answer on whether we can help, and where we cannot\n- A suggested next step you are free to take or ignore\n\nThere is nothing to prepare and no obligation to buy, and you can stop the conversation at any point if it is not useful to you. If now is not the right time, tell me when would be better and I will come back then. If someone else looks after this, I would be grateful if you could point me to them, so that I do not take more of your time than needed.\n\n${i.cta}\n\nBest regards,\n${sender}` },
    { step: 1, subject: `Re: ${subject}`, delayDays: delays[1],
      body: `Hi ${hi},\n\nI wrote to you a few days ago and wanted to add something more useful than a reminder.\n\nWhen people consider a change like this, the hard part is rarely deciding that it matters. It is finding the time to look into it, knowing what to ask and being sure the effort will be worth it. So here are three questions you can use, whether or not you ever speak with us:\n\n- What does the current way of doing this cost you in hours each month?\n- What happens when it goes wrong, and who has to deal with it?\n- If it worked smoothly, what would your team do with the time saved?\n\n${about}${usp ? ` ${usp}.` : ""}${pain ? ` We focus on this because of a problem we hear often: ${pain}.` : ""}\n\nIf the answers to those questions show that something could be better at ${i.lead.name}, I would be glad to talk it through. If they show that all is well, that is good news too and you can safely ignore this message.\n\nWould a short written summary help more than a call? Reply with the word "summary" and I will send one that you can read when it suits you, or forward to whoever handles this.\n\nBest regards,\n${sender}` },
    { step: 2, subject: "Should I close the loop?", delayDays: delays[2],
      body: `Hi ${hi},\n\nThis is my last message on this, so that I am not cluttering your inbox. I have not heard back, which usually means one of a few things, and each of them is perfectly fine.\n\n- The timing is wrong. If so, tell me a better month and I will get in touch then.\n- I have reached the wrong person. A name or a forwarded message would be a great help.\n- You already have this covered. That is good to hear, and there is no need to reply at all.\n- You are interested but busy. A one-line answer is enough, and I will do the rest.\n\nFor your reference, here is the short version of why I wrote. ${about}${usp ? ` ${usp}.` : ""} I thought it could be relevant to ${i.lead.name}, and I would rather ask you directly than assume either way.\n\nIf it becomes useful later, you can simply reply to this email, even months from now, and we will pick up from here without starting again. I will not chase you in the meantime.\n\nThank you for reading, and I wish you and your team a productive few months ahead.\n\nAll the best,\n${sender}` },
  ];
}
