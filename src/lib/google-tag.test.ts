import { describe, expect, it } from "vitest";
import { DEFAULT_GOOGLE_TAG_ID, googleTagId, googleTagSrc } from "./google-tag";

describe("Google tag on the public website", () => {
  it("loads the Hifi Marketing container in production by default", () => {
    expect(googleTagId({ NODE_ENV: "production" })).toBe(DEFAULT_GOOGLE_TAG_ID);
    expect(googleTagSrc("GTM-MP28KXJT")).toBe("https://www.googletagmanager.com/gtm.js?id=GTM-MP28KXJT");
  });

  it("never loads in development or tests", () => {
    expect(googleTagId({ NODE_ENV: "development" })).toBeNull();
    expect(googleTagId({ NODE_ENV: "test", GOOGLE_TAG_ID: "GTM-ABC123" })).toBeNull();
  });

  it("can be changed or switched off with GOOGLE_TAG_ID", () => {
    expect(googleTagId({ NODE_ENV: "production", GOOGLE_TAG_ID: " g-abcde12345 " })).toBe("G-ABCDE12345");
    expect(googleTagId({ NODE_ENV: "production", GOOGLE_TAG_ID: "off" })).toBeNull();
    expect(googleTagId({ NODE_ENV: "production", GOOGLE_TAG_ID: "" })).toBeNull();
  });

  it("refuses an ID that could break out of the script", () => {
    expect(googleTagId({ NODE_ENV: "production", GOOGLE_TAG_ID: "GTM-1');alert(1);//" })).toBeNull();
    expect(googleTagId({ NODE_ENV: "production", GOOGLE_TAG_ID: "UA-1234" })).toBeNull();
  });
});
