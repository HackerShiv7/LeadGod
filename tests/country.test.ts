import { describe, expect, it } from "vitest";
import { COUNTRIES } from "@/lib/app/country";

describe("COUNTRIES", () => {
  it("lists real countries once each", () => {
    expect(COUNTRIES).toEqual(expect.arrayContaining(["India", "Germany", "United States"]));
    expect(COUNTRIES).not.toContain("European Union");
    expect(new Set(COUNTRIES).size).toBe(COUNTRIES.length);
  });
});
