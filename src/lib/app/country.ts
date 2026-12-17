const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/** Every real country name, keyed in lower case, so a town at the end of an address is never taken for a country. */
const known = new Map<string, string>();
for (const a of letters) for (const b of letters) {
  const code = a + b;
  if (code === "ZZ") continue;
  const n = names.of(code);
  if (n) known.set(n.toLowerCase(), n);
}
const aliases: Record<string, string> = { usa: "US", "united states of america": "US", uk: "GB", uae: "AE" };

/** A readable country name for a lead: the stored country (name or two-letter code), else the last part of its address. "" when unsure. */
export function countryOf(l: { country: string | null; address: string | null }): string {
  for (const raw of [(l.country ?? "").trim(), (l.address ?? "").split(",").pop()?.trim() ?? ""]) {
    const code = /^[A-Za-z]{2}$/.test(raw) && raw === l.country?.trim() ? raw.toUpperCase() : aliases[raw.toLowerCase()];
    const name = code ? names.of(code) : known.get(raw.toLowerCase());
    if (name) return name;
  }
  return "";
}
