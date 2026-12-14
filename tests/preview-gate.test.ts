import { describe, expect, it } from "vitest";
import { maskEmail, maskText, maskWord, PREVIEW, tierOf } from "@/lib/app/preview-gate";

describe("guest preview gate", () => {
  it("opens 10, partly masks the next 10, locks the rest", () => {
    expect([0, 9].map(tierOf)).toEqual(["open", "open"]);
    expect([10, 19].map(tierOf)).toEqual(["partial", "partial"]);
    expect([20, PREVIEW.total - 1].map(tierOf)).toEqual(["locked", "locked"]);
  });
  it("masks the middle of words and never returns the original word", () => {
    expect(maskWord("Coimbatore")).toBe("Co•••••••e");
    expect(maskWord("IT")).toBe("I•");
    expect(maskText("Priya Raman")).toBe("Pr••a Ra••n");
    for (const w of ["Aurelio", "Hugo", "Selma", "Ottavio"]) expect(maskWord(w)).not.toBe(w);
  });
  it("masks an email but keeps the extension and the @", () => {
    expect(maskEmail("priya.raman@acme-labs.com")).toBe("pr••••••••n@ac••••••s.com");
    expect(maskEmail("a@b.co")).toBe("a@b.co");
    expect(maskEmail(null)).toBe("");
  });
});
