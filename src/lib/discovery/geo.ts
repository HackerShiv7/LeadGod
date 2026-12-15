import { env } from "@/lib/core/env";

/** One step of the "start near, then widen" search: city → state → country → continent. */
export type Rung = {
  scope: "city" | "state" | "country" | "continent";
  label: string;
  /** OpenStreetMap relation/way, used to search the whole area (state, country). */
  osm?: { type: string; id: number };
  countryCode?: string;
  /** south, west, north, east: used to split a big area into tiles that are searched at the same time. */
  bbox?: [number, number, number, number];
};

const CONTINENTS: Record<string, string> = {
  Africa: "dz ao bj bw bf bi cm cv cf td km cg cd ci dj eg gq er sz et ga gm gh gn gw ke ls lr ly mg mw ml mr mu ma mz na ne ng rw st sn sc sl so za ss sd tz tg tn ug zm zw",
  Asia: "af am az bh bd bt bn kh cn ge in id ir iq il jp jo kz kw kg la lb my mv mn mm np kp om pk ps ph qa sa sg kr lk sy tw tj th tl tr tm ae uz vn ye",
  Europe: "al ad at by be ba bg hr cy cz dk ee fi fr de gr hu is ie it xk lv li lt lu mt md mc me nl mk no pl pt ro ru sm rs sk si es se ch ua gb va",
  "North America": "ag bs bb bz ca cr cu dm do sv gd gt ht hn jm mx ni pa kn lc vc tt us",
  "South America": "ar bo br cl co ec gy py pe sr uy ve",
  Oceania: "au fj ki mh fm nr nz pw pg ws sb to tv vu",
};
export const continentOf = (code: string) => Object.entries(CONTINENTS).find(([, v]) => v.split(" ").includes(code.toLowerCase()))?.[0] ?? null;

type NomRow = {
  osm_type?: string; osm_id?: number; addresstype?: string; boundingbox?: string[]; display_name?: string;
  address?: Record<string, string>;
};

// Nominatim asks for at most one request a second.
let chain: Promise<unknown> = Promise.resolve();
const nominatim = (params: Record<string, string>): Promise<NomRow[]> => {
  const run = async () => {
    const res = await fetch(`${env.NOMINATIM_URL}?${new URLSearchParams({ format: "json", limit: "1", addressdetails: "1", ...params })}`, {
      headers: { "user-agent": env.HTTP_USER_AGENT, accept: "application/json" }, signal: AbortSignal.timeout(20_000),
    });
    if (!res.ok) throw new Error(`Nominatim ${res.status}`);
    return (await res.json()) as NomRow[];
  };
  const next = chain.then(() => new Promise((r) => setTimeout(r, 1100))).then(run);
  chain = next.catch(() => undefined);
  return next;
};

const cache = new Map<string, Rung[]>();
const bboxOf = (r?: NomRow): [number, number, number, number] | undefined => { const b = r?.boundingbox?.map(Number); return b && b.length === 4 && b.every(Number.isFinite) ? [b[0], b[2], b[1], b[3]] : undefined; };
const origins = new Map<string, { lat: number; lon: number }>();
/** The middle of the place the search was started at (already looked up by placeLadder, so no extra request). */
export async function originOf(location: string): Promise<{ lat: number; lon: number } | null> {
  await placeLadder(location).catch(() => []);
  return origins.get(location.toLowerCase().trim()) ?? null;
}
export function distanceKm(a: { lat: number; lon: number }, lat: number, lon: number) {
  const R = 6371, d = Math.PI / 180;
  const x = Math.sin(((lat - a.lat) * d) / 2) ** 2 + Math.cos(a.lat * d) * Math.cos(lat * d) * Math.sin(((lon - a.lon) * d) / 2) ** 2;
  return Math.round(2 * R * Math.asin(Math.sqrt(x)) * 10) / 10;
}
const osmOf = (r?: NomRow) => (r?.osm_type && r.osm_id ? { type: r.osm_type, id: r.osm_id } : undefined);

/**
 * Work out the places to search, nearest first. A place that is already a state or country starts there.
 * Continents are only returned when asked for, because they suit web search but not OpenStreetMap.
 */
const pending = new Map<string, Promise<Rung[]>>();
/** Searches that start together for the same place share one lookup, so the one-request-a-second limit is not used up by copies. */
export function placeLadder(location: string, opts: { continent?: boolean } = {}): Promise<Rung[]> {
  const key = `${location.toLowerCase().trim()}|${opts.continent ? 1 : 0}`;
  const hit = cache.get(key);
  if (hit) return Promise.resolve(hit);
  const run = pending.get(key) ?? lookupLadder(location, opts, key).finally(() => pending.delete(key));
  pending.set(key, run);
  return run;
}

async function lookupLadder(location: string, opts: { continent?: boolean }, key: string): Promise<Rung[]> {
  const [first] = await nominatim({ q: location });
  if (!first) return [];
  const fb = bboxOf(first);
  if (fb) origins.set(location.toLowerCase().trim(), { lat: (fb[0] + fb[2]) / 2, lon: (fb[1] + fb[3]) / 2 });
  const a = first.address ?? {};
  const code = a.country_code;
  const rungs: Rung[] = [];
  const type = first.addresstype ?? "";
  const isCountry = type === "country" || (!!a.country && !a.state && !a.city && !a.town && !a.village && !a.county);
  const isState = type === "state" || type === "province" || type === "region";
  if (!isCountry && !isState) rungs.push({ scope: "city", label: location, osm: undefined, countryCode: code, bbox: fb });
  if (!isCountry && a.state) {
    const [s] = isState ? [first] : await nominatim({ q: `${a.state}, ${a.country ?? ""}`, featuretype: "state" });
    rungs.push({ scope: "state", label: a.state, osm: osmOf(s ?? first), countryCode: code, bbox: bboxOf(s ?? first) });
  }
  if (a.country) {
    const [c] = isCountry ? [first] : await nominatim({ q: a.country, featuretype: "country" });
    rungs.push({ scope: "country", label: a.country, osm: osmOf(c), countryCode: code, bbox: bboxOf(c) });
  }
  const continent = code ? continentOf(code) : null;
  if (opts.continent && continent) rungs.push({ scope: "continent", label: continent, countryCode: code });
  cache.set(key, rungs);
  return rungs;
}
