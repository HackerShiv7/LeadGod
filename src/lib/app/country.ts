const names = new Intl.DisplayNames(["en"], { type: "region", fallback: "none" });
const letters = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");
/** Codes that Intl names but that are not places to search. */
const skip = new Set(["EU", "EZ", "UN", "ZZ", "XA", "XB", "QO"]);
/** Every country name, for choosing where to search for customers. */
export const COUNTRIES: string[] = [...new Set(letters.flatMap((a) => letters.map((b) => a + b)).filter((c) => !skip.has(c)).map((c) => names.of(c)).filter((n): n is string => !!n))].sort((a, b) => a.localeCompare(b));
