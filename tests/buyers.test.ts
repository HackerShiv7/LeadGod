import { describe, expect, it } from "vitest";
import { ensureSix } from "@/lib/research/strategy";

const hay = "Hackover Security: cybersecurity training, ethical hacking workshops and certification courses for students";

describe("buyer fit", () => {
  it("never pads a cybersecurity trainer with software companies", () => {
    const out = ensureSix([{ name: "Colleges", industry: "college", rationale: "", keywords: [] }, { name: "IT and software companies", industry: "software company", rationale: "", keywords: [] }], hay);
    expect(out.length).toBe(6);
    expect(out.some((s) => /software|it companies/i.test(`${s.name} ${s.industry}`))).toBe(false);
    expect(out.some((s) => /engineering college/i.test(s.industry))).toBe(true);
  });
  it("drops audiences the product analysis says would not buy", () => {
    const out = ensureSix([{ name: "Dental clinics", industry: "dental clinic", rationale: "", keywords: [] }, { name: "Salons", industry: "hair salon", rationale: "", keywords: [] }, { name: "Gyms", industry: "gym", rationale: "", keywords: [] }], "bookings and appointments", ["hair salon"]);
    expect(out.some((s) => s.industry === "hair salon")).toBe(false);
  });
});
