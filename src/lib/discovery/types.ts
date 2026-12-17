export type Candidate = {
  name: string;
  website?: string | null;
  phone?: string | null;
  address?: string | null;
  city?: string | null;
  region?: string | null;
  country?: string | null;
  lat?: number | null;
  lon?: number | null;
  industry?: string | null;
  description?: string | null;
  employeeEstimate?: string | null;
  /** Business emails listed by the source (for example Overture). They are unverified. */
  emails?: string[];
  sourceRef: string;
  sourceUrl?: string | null;
};

export type PlannedQuery = {
  provider: "osm" | "exa" | "demo" | "wikidata" | "overture" | "serper" | "geoapify" | "google_places";
  query: string;
  params: Record<string, unknown>;
  rationale: string;
  generatedBy: "ai" | "template";
};

export type ProviderResult = { candidates: Candidate[]; costCents: number; isDemo: boolean };
