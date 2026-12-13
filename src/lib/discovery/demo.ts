import type { Candidate } from "./types";

/**
 * Labeled demo provider. Produces obviously fictional businesses on reserved
 * `.example` domains so the whole pipeline can be rehearsed without keys.
 * Everything it creates is flagged `isDemo` and shown with a Demo badge.
 */
const A = ["Riverside", "Maple", "Harbor", "Northgate", "Cedar", "Summit", "Lakeview", "Oakwood", "Brightside", "Granite", "Willow", "Pioneer"];
const hash = (s: string) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);

export function demoCandidates(industry: string, location: string, limit: number, salt = ""): Candidate[] {
  const noun = industry.trim().replace(/s$/i, "").split(/\s+/).slice(-1)[0] || "Business";
  const h0 = hash(`${industry}|${location}|${salt}`);
  return Array.from({ length: Math.min(limit, 8) }, (_, i) => {
    const a = A[(h0 + i * 5) % A.length];
    const slug = `${a}-${noun}`.toLowerCase().replace(/[^a-z0-9-]/g, "");
    const city = location.split(",")[0]?.trim() || "Demo City";
    return {
      name: `${a} ${noun.charAt(0).toUpperCase() + noun.slice(1)} (Demo)`,
      website: `https://${slug}-${(h0 + i) % 97}.example`,
      city,
      industry,
      description: "Fictional demo business generated for rehearsal. Not a real company.",
      sourceRef: `demo:${slug}-${(h0 + i) % 97}`,
    };
  });
}
