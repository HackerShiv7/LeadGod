export type Traffic = { source: "tranco"; rank: number | null; asOf: string | null; label: string };

/**
 * Popularity of a website from the Tranco list (https://tranco-list.eu), a free research ranking of the top 1 million sites
 * built from several public sources. It is a rank, not a visit count, and small business sites are usually not on it.
 * Returns null when the service cannot be reached, so the caller says "not available" instead of guessing.
 */
export async function trafficFor(domain: string): Promise<Traffic | null> {
  if (!domain) return null;
  try {
    const res = await fetch(`https://tranco-list.eu/api/ranks/domain/${encodeURIComponent(domain.replace(/^www\./, ""))}`, { signal: AbortSignal.timeout(8000) });
    if (!res.ok) return null;
    const j = (await res.json()) as { ranks?: { date: string; rank: number }[] };
    const latest = j.ranks?.[0];
    if (!latest) return { source: "tranco", rank: null, asOf: null, label: "Not in the top 1 million sites (Tranco), so low traffic" };
    return { source: "tranco", rank: latest.rank, asOf: latest.date, label: `Global rank #${latest.rank.toLocaleString("en-US")} of the top 1 million (Tranco, ${latest.date})` };
  } catch { return null; }
}
