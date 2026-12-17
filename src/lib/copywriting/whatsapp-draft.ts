import { shortOffer } from "./offer";

/** A WhatsApp pitch built only from what the seller wrote about themselves. A preview: nothing is sent from here. */
export function whatsappDraft(s: { name: string; offer: string; usps: string; pain: string; website: string }, to: { name: string; city: string | null }): string {
  const one = (t: string) => t.split(/[.\n]/)[0].trim();
  const place = to.city ? ` in ${to.city}` : "";
  return [
    `Hello team at ${to.name} 👋`,
    `I am reaching out from *${s.name}*. I came across your business${place} while looking for organisations we may be able to help, and I wanted to introduce ourselves properly instead of sending a one-line pitch that tells you nothing.`,
    `*What we do*\n${shortOffer(s.offer) || `${s.name} works with businesses like yours`}.`,
    one(s.usps) ? `*What makes us different*\n${shortOffer(s.usps)}.` : "",
    `*Where we usually help*\n${one(s.pain) ? `${one(s.pain)}.` : "Teams often want to save time on routine work, avoid costly mistakes and get dependable support when something stops working."}`,
    `*What you can expect from a first conversation*\n✅ A short call of about 15 minutes, at a time that suits you\n✅ A few simple questions about how you work today, so that the advice fits your situation\n✅ A straight answer on whether we can help, and if we cannot, we will say so\n✅ No obligation and no pressure to buy anything`,
    `If this is something you handle, just reply *YES* and tell me a good time to call. If someone else in your team looks after it, I would be grateful if you could pass this message on to them.`,
    s.website ? `You can read more about us here: ${s.website}` : "",
    `Thank you for your time, and I wish you a good day.\n\n${s.name}`,
    `_Reply STOP and we will not message you again._`,
  ].filter(Boolean).join("\n\n");
}
