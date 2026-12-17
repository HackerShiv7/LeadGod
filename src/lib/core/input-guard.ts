import { assertPublicUrl } from "@/lib/core/safe-fetch";

/** A path on this site, or the fallback. A form's "back" value is user input and must never send anyone to another site. */
export function localPath(path: string, fallback = "/app"): string {
  if (!path.startsWith("/")) return fallback;
  const u = new URL(path, "http://x");
  return u.host === "x" && !u.pathname.startsWith("//") ? `${u.pathname}${u.search}` : fallback;
}

/** An unknown timezone throws inside the send queue, so it is refused when saved. */
export function validTimezone(tz: string): string {
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); } catch { throw new Error("That timezone isn't recognised. Use a name like Asia/Kolkata."); }
  return tz;
}

const PORTS = { smtp: [25, 465, 587, 2525], imap: [143, 993] };

/** The server connects to whatever mail host a user types, so only public hosts on mail ports are allowed. */
export async function assertMailServer(host: string, port: number, kind: keyof typeof PORTS): Promise<void> {
  const refuse = () => new Error(`Use your mail provider's ${kind.toUpperCase()} server name and port (${PORTS[kind].join(", ")}).`);
  if (!PORTS[kind].includes(port) || !/^[A-Za-z0-9.-]{1,253}$/.test(host)) throw refuse();
  try { await assertPublicUrl(`https://${host}`); } catch { throw refuse(); }
}
