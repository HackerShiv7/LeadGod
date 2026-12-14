import { describe, expect, it } from "vitest";
import { keepRelevant } from "@/lib/discovery/relevance";
import { planQueries } from "@/lib/discovery/queries";

const c = (name: string, website: string, description = "") => ({ name, website, description, sourceRef: name });

describe("profession double-check", () => {
  it("keeps salons and drops dental clinics from a salon search (no AI needed)", async () => {
    const { kept, dropped } = await keepRelevant("hair salon", [c("Glow Hair Salon", "https://glow.test"), c("Bright Smile Dental Clinic", "https://smile.test", "Family dentist and orthodontics"), c("Top 10 salons in Austin", "https://list.test", "hair salon directory")]);
    expect(kept.map((x) => x.name)).toContain("Glow Hair Salon");
    expect(kept.map((x) => x.name)).not.toContain("Bright Smile Dental Clinic");
    expect(dropped.map((x) => x.name)).toContain("Bright Smile Dental Clinic");
  });
  it("cannot judge a profession it has no words for, so keeps the result", async () => {
    const { kept } = await keepRelevant("llama farm", [c("Andes Llamas", "https://andes.test")]);
    expect(kept).toHaveLength(1);
  });
  it("a web search for a brief plans only that brief's profession", async () => {
    const plans = await planQueries({
      company: { name: "X", website: "https://x.test" } as never,
      profile: { productsServices: "booking", idealCustomerProfile: "", targetIndustries: ["dental clinic", "hair salon", "gym"], excludedIndustries: [], targetRegions: [], targetCountries: [] } as never,
      brief: { name: "Hair salons in Austin", description: "", targetIndustry: "hair salon", targetLocation: "Austin, Texas", companySize: "", leadRequirements: "" } as never,
      provider: "exa",
    });
    expect(plans.length).toBeGreaterThan(0);
    for (const p of plans) { expect(p.query.toLowerCase()).toContain("hair salon"); expect(p.query.toLowerCase()).not.toMatch(/dental|gym/); }
  });
});
