/** Turns a raw error into a sentence a visitor can act on. Raw SQL, stack text and keys never reach the screen. */
export function friendlyError(e: unknown): string {
  const m = e instanceof Error ? e.message : String(e ?? "");
  if (/SQLITE_BUSY|database is locked|SQLITE_LOCKED/i.test(m)) return "The system was busy for a moment. Please try again.";
  if (/Failed query|SQLITE|libsql|drizzle/i.test(m)) return "Something went wrong while saving. Please try again in a moment.";
  if (/timed? ?out|aborted|fetch failed|ECONN|ENOTFOUND|network/i.test(m)) return "A connection timed out. Please try again.";
  if (/429|rate limit|quota/i.test(m)) return "The service is busy right now. Please try again in a few minutes.";
  if (/Describe your business|enter your website|valid (website|domain)/i.test(m)) return m.slice(0, 160);
  return "Something went wrong. Please try again.";
}
