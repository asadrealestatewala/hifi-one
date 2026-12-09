import { describe, expect, it } from "vitest";
import { isStaleVersionError } from "./deploy-skew";

describe("isStaleVersionError", () => {
  it("recognises a button from a page opened before the new version went live", () => {
    expect(isStaleVersionError({ name: "UnrecognizedActionError", message: "x" })).toBe(true);
    expect(isStaleVersionError({ name: "Error", message: 'Server Action "00a75c1f" was not found on the server. \nRead more: …' })).toBe(true);
    expect(isStaleVersionError({ name: "ChunkLoadError", message: "Loading chunk 123 failed." })).toBe(true);
    expect(isStaleVersionError({ name: "Error", message: "Loading CSS chunk app-layout failed" })).toBe(true);
  });
  it("leaves every other error to the normal error page", () => {
    expect(isStaleVersionError({ name: "Error", message: "An unexpected response was received from the server." })).toBe(false);
    expect(isStaleVersionError({ name: "TypeError", message: "x is undefined" })).toBe(false);
    expect(isStaleVersionError(null)).toBe(false);
  });
});
