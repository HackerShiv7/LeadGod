/** Is `now` inside the mailbox's sending window (local office hours + allowed weekdays)? */
export function inSendWindow(now: Date, o: { timezone: string; start: string; end: string; days: number[] }): boolean {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: o.timezone, weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const get = (t: string) => parts.find((p) => p.type === t)?.value ?? "";
  const dow = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(get("weekday"));
  const mins = Number(get("hour")) * 60 + Number(get("minute"));
  const [sh, sm] = o.start.split(":").map(Number);
  const [eh, em] = o.end.split(":").map(Number);
  return o.days.includes(dow) && mins >= sh * 60 + sm && mins < eh * 60 + em;
}

/** Local calendar date (YYYY-MM-DD) and hour in a timezone. */
export function localParts(now: Date, timezone: string) {
  const p = new Intl.DateTimeFormat("en-CA", { timeZone: timezone, year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", hourCycle: "h23" }).formatToParts(now);
  const g = (t: string) => p.find((x) => x.type === t)?.value ?? "";
  return { date: `${g("year")}-${g("month")}-${g("day")}`, hour: Number(g("hour")) };
}
