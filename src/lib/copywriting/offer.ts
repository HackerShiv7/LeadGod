/** A readable summary of what the seller offers: the first sentence, cut to its first three items when it is a long list. */
export function shortOffer(text: string): string {
  const sentence = text.split(/[.;\n]/)[0].trim();
  const items = sentence.replace(/\([^)]*\)/g, "").split(/,\s*/).map((s) => s.replace(/\s+/g, " ").trim()).filter(Boolean);
  if (items.length <= 3) return sentence;
  const [a, b, c] = items;
  return `${a}, ${b} and ${c.replace(/^and\s+/i, "")}, among other services`;
}
