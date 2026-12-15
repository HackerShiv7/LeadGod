/** Phone number helpers. India is the default country; a leading + always wins. */
export function toE164(raw: string, defaultCc = "91"): string | null {
  const plus = raw.trim().startsWith("+");
  let d = raw.replace(/\D/g, "");
  if (!d) return null;
  if (d.startsWith("00")) d = d.slice(2);
  else if (!plus) {
    if (d.length === 11 && d.startsWith("0")) d = defaultCc + d.slice(1);
    else if (d.length === 10) d = defaultCc + d;
  }
  return d.length >= 9 && d.length <= 15 && /^[1-9]/.test(d) ? d : null;
}
/** Indian mobiles start with 6-9. Landlines (STD codes) cannot be on WhatsApp, so they are skipped. Other countries are allowed because their numbering cannot be judged here. */
export const canHaveWhatsApp = (e164: string) => (e164.startsWith("91") ? /^91[6-9]\d{9}$/.test(e164) : true);
export const prettyPhone = (e164: string) => (e164.startsWith("91") && e164.length === 12 ? `+91 ${e164.slice(2, 7)} ${e164.slice(7)}` : `+${e164}`);
