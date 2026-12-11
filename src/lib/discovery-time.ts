// Time zone arithmetic for discovery calls, shared by the server and the booking page in the browser (no Node or database imports).
export function validTimezone(tz: string | null | undefined): tz is string {
  if (!tz || tz.length > 64) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
}

function offsetMinutes(at: Date, tz: string): number {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" }).formatToParts(at);
  const g = (t: string) => Number(parts.find((p) => p.type === t)?.value ?? 0);
  return Math.round((Date.UTC(g("year"), g("month") - 1, g("day"), g("hour") % 24, g("minute"), g("second")) - Math.floor(at.getTime() / 1000) * 1000) / 60_000);
}

// The moment it is `hhmm` on `date` in `tz`.
export function zonedTime(date: string, hhmm: string, tz: string): Date {
  const guess = Date.UTC(Number(date.slice(0, 4)), Number(date.slice(5, 7)) - 1, Number(date.slice(8, 10)), Number(hhmm.slice(0, 2)), Number(hhmm.slice(3, 5)));
  const first = offsetMinutes(new Date(guess), tz);
  let t = guess - first * 60_000;
  const second = offsetMinutes(new Date(t), tz);
  if (second !== first) t = guess - second * 60_000;
  return new Date(t);
}

// The date and minutes past midnight on the wall clock in `tz`.
export function wallClock(at: Date, tz: string): { date: string; minutes: number } {
  const local = new Date(at.getTime() + offsetMinutes(at, tz) * 60_000);
  return { date: local.toISOString().slice(0, 10), minutes: local.getUTCHours() * 60 + local.getUTCMinutes() };
}

const mins = (t: string) => Number(t.slice(0, 2)) * 60 + Number(t.slice(3, 5));

// Whether a slot falls inside the Client's waking hours in their chosen time zone (the booking page's filter).
export function fitsClientDay(startIso: string, durationMin: number, tz: string, earliest: string, latest: string) {
  const start = new Date(startIso);
  const a = wallClock(start, tz), b = wallClock(new Date(start.getTime() + (durationMin - 1) * 60_000), tz);
  return a.date === b.date && a.minutes >= mins(earliest) && b.minutes + 1 <= mins(latest);
}
