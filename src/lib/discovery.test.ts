import { describe, expect, it } from "vitest";
import { computeSlots, parseNudgeDays } from "./discovery";
import { fitsClientDay, validTimezone, wallClock, zonedTime } from "./discovery-time";

const cal = { timezone: "Asia/Karachi", workStart: "09:00", workEnd: "18:30", lunchMinutes: 30, workDays: [1, 2, 3, 4, 5] };
const base = { calendar: cal, holidays: [] as string[], lunchStart: "13:00", daysAhead: 1, clientTimezone: "Asia/Karachi", clientEarliest: "00:00", clientLatest: "24:00", busy: [] as { start: Date; end: Date }[] };
// Friday 11 Dec 2026, 18:00 PKT: the next working day is Monday 14 Dec
const fridayEvening = new Date("2026-12-11T13:00:00Z");
const pkt = (d: Date) => d.toLocaleTimeString("en-GB", { timeZone: "Asia/Karachi", hour: "2-digit", minute: "2-digit" });

describe("time zones", () => {
  it("turns a wall-clock time into the right moment, across daylight saving", () => {
    expect(zonedTime("2026-12-14", "09:00", "Asia/Karachi").toISOString()).toBe("2026-12-14T04:00:00.000Z");
    expect(zonedTime("2026-12-14", "09:00", "Europe/London").toISOString()).toBe("2026-12-14T09:00:00.000Z");
    expect(zonedTime("2026-07-14", "09:00", "Europe/London").toISOString()).toBe("2026-07-14T08:00:00.000Z");
    expect(zonedTime("2026-12-14", "09:00", "America/New_York").toISOString()).toBe("2026-12-14T14:00:00.000Z");
    expect(wallClock(new Date("2026-12-14T04:00:00Z"), "America/New_York")).toEqual({ date: "2026-12-13", minutes: 23 * 60 });
  });
  it("accepts real IANA zones only", () => {
    expect(validTimezone("Europe/London")).toBe(true);
    expect(validTimezone("Mars/Olympus")).toBe(false);
    expect(validTimezone("")).toBe(false);
  });
});

describe("booking slots", () => {
  it("offers office hours on the next working day, skipping the weekend and lunch", () => {
    const s = computeSlots({ ...base, now: fridayEvening, durationMin: 30 });
    expect(s.length).toBe(18); // 9:00 to 18:30 is 19 half hours, less lunch
    expect(pkt(s[0])).toBe("09:00");
    expect(s[0].toISOString().slice(0, 10)).toBe("2026-12-14");
    expect(s.map(pkt)).not.toContain("13:00");
    expect(pkt(s[s.length - 1])).toBe("18:00");
  });
  it("offers 15-minute slots on a 15-minute grid", () => {
    const s = computeSlots({ ...base, now: fridayEvening, durationMin: 15 });
    expect(s.length).toBe(36);
    expect(s.map(pkt)).toContain("18:15");
    expect(s.map(pkt)).not.toContain("13:15");
  });
  it("skips holidays and keeps the minimum notice", () => {
    const s = computeSlots({ ...base, now: fridayEvening, durationMin: 30, holidays: ["2026-12-14"] });
    expect(s[0].toISOString().slice(0, 10)).toBe("2026-12-15");
    const monday10 = new Date("2026-12-14T05:00:00Z"); // 10:00 PKT
    const later = computeSlots({ ...base, now: monday10, durationMin: 30 });
    expect(pkt(later[0])).toBe("12:00"); // two hours' notice
  });
  it("hides the host's other calls", () => {
    const start = zonedTime("2026-12-14", "10:00", "Asia/Karachi");
    const s = computeSlots({ ...base, now: fridayEvening, durationMin: 30, busy: [{ start, end: new Date(start.getTime() + 45 * 60_000) }] });
    expect(s.map(pkt)).not.toContain("10:00");
    expect(s.map(pkt)).not.toContain("10:30");
    expect(s.map(pkt)).toContain("11:00");
  });
  it("only offers times inside the Client's own day", () => {
    const london = computeSlots({ ...base, now: fridayEvening, durationMin: 30, clientTimezone: "Europe/London", clientEarliest: "08:00", clientLatest: "20:00" });
    expect(pkt(london[0])).toBe("13:30"); // 8:30 in London, the first slot at or after 8:00 that isn't lunch
    const ny = computeSlots({ ...base, now: fridayEvening, durationMin: 30, clientTimezone: "America/New_York", clientEarliest: "08:00", clientLatest: "20:00" });
    expect(ny.map(pkt)).toEqual(["18:00"]); // 8:00 AM in New York
    expect(fitsClientDay(ny[0].toISOString(), 30, "America/New_York", "08:00", "20:00")).toBe(true);
    expect(fitsClientDay(london[0].toISOString(), 30, "America/New_York", "08:00", "20:00")).toBe(false);
  });
});

it("reads the reminder days", () => {
  expect(parseNudgeDays("5, 2,2, 40, x")).toEqual([2, 5]);
  expect(parseNudgeDays("")).toEqual([]);
});
