import { describe, expect, it } from "vitest";
import { CONSENT_KEY, CONSENT_MAX_AGE, CONSENT_REGIONS, mayLoadTag, needsConsent, readConsent, showBanner, writeConsent } from "./site-consent";

function memoryStore(initial: Record<string, string> = {}) {
  const m = new Map(Object.entries(initial));
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v) };
}

describe("who is asked before the Google tag loads", () => {
  it("asks visitors in the UK and Europe, and on UK pages", () => {
    expect(needsConsent("Europe/London", "/site")).toBe(true);
    expect(needsConsent("Europe/Dublin", "/")).toBe(true);
    expect(needsConsent("Atlantic/Canary", "/")).toBe(true);
    expect(needsConsent("Asia/Karachi", "/site/uk")).toBe(true);
    expect(needsConsent("America/New_York", "/site/uk/seo-agency")).toBe(true);
  });
  it("asks when the time zone is unknown", () => {
    expect(needsConsent(undefined, "/")).toBe(true);
    expect(needsConsent("", "/site")).toBe(true);
  });
  it("does not ask elsewhere, so nothing changes there", () => {
    expect(needsConsent("America/New_York", "/site/us")).toBe(false);
    expect(needsConsent("Asia/Karachi", "/")).toBe(false);
    expect(needsConsent("Asia/Dubai", "/site/ukraine-news")).toBe(false);
  });
  it("covers the UK, every EEA country and Switzerland in Google's regional default", () => {
    expect(CONSENT_REGIONS).toHaveLength(32);
    expect(CONSENT_REGIONS).toEqual(expect.arrayContaining(["GB", "IE", "DE", "FR", "NO", "IS", "LI", "CH"]));
  });
});

describe("the visitor's choice", () => {
  it("is remembered and read back", () => {
    const s = memoryStore();
    writeConsent(s, "granted", 1000);
    expect(readConsent(s, 2000)).toBe("granted");
    writeConsent(s, "denied", 3000);
    expect(readConsent(s, 4000)).toBe("denied");
  });
  it("expires after six months, so the visitor is asked again", () => {
    const s = memoryStore();
    writeConsent(s, "granted", 0);
    expect(readConsent(s, CONSENT_MAX_AGE + 1)).toBeNull();
  });
  it("ignores damaged values and blocked storage", () => {
    expect(readConsent(memoryStore({ [CONSENT_KEY]: "not json" }))).toBeNull();
    expect(readConsent(memoryStore({ [CONSENT_KEY]: JSON.stringify({ v: "yes", at: Date.now() }) }))).toBeNull();
    const blocked = { getItem: () => { throw new Error("blocked"); }, setItem: () => { throw new Error("blocked"); } };
    expect(readConsent(blocked)).toBeNull();
    expect(() => writeConsent(blocked, "granted")).not.toThrow();
  });
});

describe("loading the tag and showing the banner", () => {
  it("loads nothing for a visitor who must choose and has not (denied case)", () => {
    expect(mayLoadTag(null, true)).toBe(false);
    expect(showBanner(null, true)).toBe(true);
  });
  it("loads nothing after Reject, even outside Europe", () => {
    expect(mayLoadTag("denied", true)).toBe(false);
    expect(mayLoadTag("denied", false)).toBe(false);
    expect(showBanner("denied", true)).toBe(false);
  });
  it("loads after Accept", () => {
    expect(mayLoadTag("granted", true)).toBe(true);
    expect(showBanner("granted", true)).toBe(false);
  });
  it("loads as before, with no banner, where no consent is needed", () => {
    expect(mayLoadTag(null, false)).toBe(true);
    expect(showBanner(null, false)).toBe(false);
  });
});
