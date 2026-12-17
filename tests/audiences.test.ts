import { describe, expect, it } from "vitest";
import { tagsForIndustry } from "@/lib/discovery/osm";
import { cityInHeadline } from "@/lib/research/site";

describe("broad audiences and headline cities", () => {
  it("can search the audiences an AI plan names", () => {
    for (const a of ["retail store", "professional services firm", "small business", "trading firm", "manufacturing company"]) expect(tagsForIndustry(a).length, a).toBeGreaterThan(0);
  });
  it("reads the city from a page title", () => {
    expect(cityInHeadline("Tally Software in Coimbatore | Tally Authorized Partner")).toBe("Coimbatore, India");
    expect(cityInHeadline("Accounting made easy")).toBe("");
  });
});
