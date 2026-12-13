import { describe, expect, it } from "vitest";
import { parseSearch } from "@/lib/discovery/plain";
import { mapPool } from "@/lib/utils";

describe("plain-English search", () => {
  it("splits industry, location and an absence signal", () => {
    const p = parseSearch("dental clinics in Austin, Texas without online booking");
    expect(p).toMatchObject({ industry: "dental clinic", location: "Austin, Texas", signals: ["missing_online_booking"] });
  });
  it("handles leading verbs and hiring", () => {
    const p = parseSearch("Find restaurants in Denver that are hiring");
    expect(p).toMatchObject({ industry: "restaurant", location: "Denver", signals: ["hiring"] });
  });
  it("does not turn 'with online booking' into a missing-booking gap", () => {
    expect(parseSearch("gyms in Leeds with online booking").signals).toEqual([]);
  });
  it("returns no location when none is given", () => {
    expect(parseSearch("plumbers").location).toBe("");
  });
});

describe("mapPool", () => {
  it("never exceeds the concurrency limit, finishes everything, and isolates errors", async () => {
    let active = 0, peak = 0;
    const errors: unknown[] = [];
    const done: number[] = [];
    await mapPool([1, 2, 3, 4, 5, 6, 7, 8], 3, async (n) => {
      active++; peak = Math.max(peak, active);
      await new Promise((r) => setTimeout(r, 10));
      active--;
      if (n === 4) throw new Error("boom");
      done.push(n);
    }, (e) => errors.push(e));
    expect(peak).toBeLessThanOrEqual(3);
    expect(done.length).toBe(7);
    expect(errors.length).toBe(1);
  });
});
