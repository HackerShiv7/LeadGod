import { describe, expect, it } from "vitest";
import { geoapifyCategories } from "@/lib/discovery/geoapify";

describe("Geoapify categories", () => {
  it("maps common business types", () => {
    expect(geoapifyCategories("dental clinic")).toContain("healthcare.dentist");
    expect(geoapifyCategories("engineering college")).toContain("education.college");
    expect(geoapifyCategories("unknown thing")).toEqual([]);
  });
});
