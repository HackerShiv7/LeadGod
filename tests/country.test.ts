import { describe, expect, it } from "vitest";
import { countryOf } from "@/lib/app/country";

describe("countryOf", () => {
  it("returns countries only, never towns or states", () => {
    expect(countryOf({ country: "IN", address: null })).toBe("India");
    expect(countryOf({ country: null, address: "12 Road, Coimbatore 641001, India" })).toBe("India");
    expect(countryOf({ country: null, address: "Kursi Road, Meerut" })).toBe("");
    expect(countryOf({ country: "Bihar", address: "Siwan" })).toBe("");
    expect(countryOf({ country: null, address: "Austin, USA" })).toBe("United States");
  });
});
