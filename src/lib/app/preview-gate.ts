/**
 * Guest preview rules. A guest sees real results, but only some of them in full:
 * the first 10 are open, the next 10 are partly masked, the rest up to 50 are locked. Everything is decided on the server,
 * so a locked row carries no real value at all (blurring in CSS alone would still send the data to the browser).
 */
export const PREVIEW = { open: 10, partial: 20, total: 50 } as const;
export type Tier = "open" | "partial" | "locked";
export const tierOf = (index: number): Tier => (index < PREVIEW.open ? "open" : index < PREVIEW.partial ? "partial" : "locked");

const DOT = "•";
/** Keeps the first two and the last letter of a word; short words keep only their first letter. */
export function maskWord(w: string): string {
  if (w.length <= 1) return w;
  if (w.length <= 3) return w[0] + DOT.repeat(w.length - 1);
  return w.slice(0, 2) + DOT.repeat(w.length - 3) + w.slice(-1);
}

/** Masks the letters and digits in the middle of each word of a name, title or domain. */
export const maskText = (s: string | null | undefined): string => (s ? s.replace(/[\p{L}\p{N}]+/gu, maskWord) : "");

/** `jo••n@ac••.com`: both halves are masked, the final extension stays so it still reads as an address. */
export function maskEmail(email: string | null | undefined): string {
  if (!email) return "";
  const [local, domain = ""] = email.split("@");
  const parts = domain.split(".");
  const ext = parts.length > 1 ? parts.pop() : "";
  return `${maskWord(local)}@${parts.map(maskWord).join(".")}${ext ? `.${ext}` : ""}`;
}

/** A constant placeholder, so a locked row reveals nothing, not even the length of the real value. */
export const LOCKED_TEXT = "••••••••";
