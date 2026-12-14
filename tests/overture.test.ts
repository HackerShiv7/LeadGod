import { describe, expect, it } from "vitest";
import { overturePattern } from "@/lib/discovery/overture";

describe("Overture category mapping", () => {
  it("maps common professions to category words", () => {
    expect(overturePattern("dental clinic")).toMatch(/dent/);
    expect(overturePattern("hair salon")).toMatch(/salon/);
    expect(overturePattern("engineering college")).toMatch(/college/);
    expect(overturePattern("IT services company")).toMatch(/software|it_service/);
  });
  it("keeps professions apart", () => {
    expect(overturePattern("hair salon")).not.toMatch(/dent/);
    expect(overturePattern("dental clinic")).not.toMatch(/salon/);
    expect(overturePattern("dental clinic")).not.toMatch(/clinic|hospital|doctor/);
  });
  it("falls back to the profession's own words, and gives up on vague ones", () => {
    expect(overturePattern("llama farming")).toBe("llama|farm");
    expect(overturePattern("company")).toBeNull();
  });
  it("only ever produces characters the sidecar accepts", () => {
    for (const t of ["dental clinic", "IT services company", "bank", "manufacturing company", "llama farming"]) expect(overturePattern(t) ?? "a").toMatch(/^[a-z0-9_|().*+\- ]{1,240}$/);
  });
});
