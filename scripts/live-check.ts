// Manual check against the live public sources: npx tsx --env-file=.env scripts/live-check.ts "dental clinic" "Austin, Texas"
import { searchOsm } from "../src/lib/discovery/osm";
import { snapshotSite, detectSignals } from "../src/lib/signals/engine";
import { enrichContacts } from "../src/lib/enrichment/engine";

async function main() {
  const [industry = "dental clinic", location = "Austin, Texas"] = process.argv.slice(2);
  const found = await searchOsm({ industry, location, limit: 6 });
  console.log(`OSM: ${found.length} businesses with websites`);
  for (const c of found.slice(0, 6)) console.log(" -", c.name, c.website);
  for (const c of found.slice(1, 5)) {
    console.log(`\n== ${c.name} (${c.website})`);
    const snap = await snapshotSite(c.website!);
    console.log("pages read:", [snap.home, ...snap.pages].filter(Boolean).map((p) => p!.finalUrl), "errors:", snap.errors);
    for (const s of detectSignals(snap, { wantsBooking: true })) console.log(`  signal: ${s.name} (${s.confidence}) :: ${s.evidence}`);
    const people = await enrichContacts({ snap, companyName: c.name, sellerContext: "booking software", signals: [] });
    console.log("  people:", people.map((p) => `${p.fullName} / ${p.title} / ${p.publishedEmail ?? "-"}`));
  }
}
main().then(() => process.exit(0), (e) => { console.error("FAILED:", e.message); process.exit(1); });
