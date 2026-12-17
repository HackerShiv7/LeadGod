import { describe, expect, it } from "vitest";
import { templateSequence } from "@/lib/copywriting/engine";
import { whatsappDraft } from "@/lib/copywriting/whatsapp-draft";

const words = (s: string) => s.split(/\s+/).filter(Boolean).length;

describe("draft length", () => {
  it("gives at least 200 words even for a thin profile", () => {
    const steps = templateSequence({ seller: { name: "Acme", website: "", description: "", products: "", usps: "", painPoints: "", senderName: "Ann" }, contact: { firstName: "A" }, lead: { name: "Beta" }, signals: [], cta: "Open to a call?" } as never, [0, 3, 5]);
    for (const s of steps) expect(words(s.body), s.subject).toBeGreaterThanOrEqual(200);
    expect(words(whatsappDraft({ name: "Acme", offer: "", usps: "", pain: "", website: "" }, { name: "Beta", city: null }))).toBeGreaterThanOrEqual(200);
  });
});
