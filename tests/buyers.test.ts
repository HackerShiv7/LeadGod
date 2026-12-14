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

describe("organisations only", () => {
  it("replaces audiences of individuals with the institutions that teach them", () => {
    const people = ["Career Switchers", "SDR Specialists", "Forensics Learners"].map((name) => ({ name, industry: "training institute", companySize: "Individual", rationale: "", keywords: [] }));
    const out = ensureSix(people, hay);
    expect(out.some((s) => s.name === "Career Switchers")).toBe(false);
    expect(out.slice(0, 2).map((s) => s.industry)).toEqual(["engineering college", "university"]);
  });
});

describe("duplicates", () => {
  it("does not list the same audience twice when the model uses a plural", () => {
    const out = ensureSix([{ name: "Engineering colleges", industry: "engineering colleges", rationale: "", keywords: [] }], hay);
    expect(out.filter((s) => /engineering/i.test(s.industry)).length).toBe(1);
  });
});

describe("same name, different industry label", () => {
  it("lists an audience only once", () => {
    const out = ensureSix([{ name: "Engineering colleges", industry: "college", rationale: "", keywords: [] }], hay);
    expect(out.filter((s) => /^engineering college/i.test(s.name)).length).toBe(1);
  });
});
