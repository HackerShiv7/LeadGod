import { describe, expect, it } from "vitest";
import { estimateSizes, ensureSix } from "@/lib/research/strategy";

describe("market size estimate", () => {
  it("leaves sizes empty (never invents a number) when no AI model is available", async () => {
    const six = ensureSix([], "school college software");
    const out = await estimateSizes(six, "Coimbatore");
    expect(out).toHaveLength(6);
    expect(out.every((s) => s.estCompanies == null)).toBe(true);
  });
  it("keeps sizes the plan already has", async () => {
    const out = await estimateSizes([{ name: "A", industry: "school", rationale: "", keywords: [], estCompanies: 500 }], "India");
    expect(out[0].estCompanies).toBe(500);
  });
});
