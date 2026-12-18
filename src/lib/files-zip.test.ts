// "Download all" naming rules: safe zip names, duplicate filenames kept apart, and the signed-link key.
import { describe, expect, it } from "vitest";
import { verifyDownload } from "./files";
import { safeName, uniqueNames, zipHref, zipKey } from "./files-zip";

describe("safeName", () => {
  it("removes characters a file name cannot hold", () => {
    expect(safeName("HB Elan 18 Dec 11:00 AM Story: Price")).toBe("HB Elan 18 Dec 11 - 00 AM Story - Price");
    expect(safeName('a/b\\c*?"<>|d')).toBe("a - b - c - d");
  });
  it("falls back when nothing is left, and caps the length", () => {
    expect(safeName("   ...  ")).toBe("files");
    expect(safeName("", "Creative")).toBe("Creative");
    expect(safeName("x".repeat(200))).toHaveLength(80);
  });
});

describe("uniqueNames", () => {
  it("keeps two files with the same name apart", () => {
    expect(uniqueNames(["a.jpg", "b.jpg", "A.jpg", "a.jpg", "notes"])).toEqual(["a.jpg", "b.jpg", "A (2).jpg", "a (3).jpg", "notes"]);
    expect(uniqueNames(["notes", "notes"])).toEqual(["notes", "notes (2)"]);
  });
});

describe("zip links", () => {
  const secret = "test-secret-test-secret-test-secret-1";
  it("are signed for one person and one record, and carry no dots in the key", () => {
    expect(zipKey("TASK", "abc")).toBe("zip~TASK~abc");
    const href = zipHref("TASK", "abc", "user1", "Day 18: posts", secret);
    const q = new URL(href, "https://x.test").searchParams;
    expect(q.get("type")).toBe("TASK");
    expect(q.get("id")).toBe("abc");
    expect(q.get("name")).toBe("Day 18 - posts");
    expect(verifyDownload(q.get("t") ?? "", secret)).toEqual({ fileId: "zip~TASK~abc", userId: "user1" });
    expect(verifyDownload(q.get("t") ?? "", "another-secret-another-secret-123456")).toBeNull();
  });
});
