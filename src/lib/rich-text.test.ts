import { describe, expect, it } from "vitest";
import { inline, toBlocks } from "./rich-text";

describe("task instructions as readable blocks", () => {
  it("groups numbered steps and bullets, keeps paragraphs", () => {
    const b = toBlocks("All posts are ready.\nSchedule them today.\n\n1. Open the PDF\n2) Download the files\n3. Schedule each post\n- Check captions\n- Check times");
    expect(b.map((x) => x.kind)).toEqual(["para", "steps", "bullets"]);
    expect(b[0].kind === "para" && b[0].lines.length).toBe(2);
    expect(b[1].kind === "steps" && b[1].items.length).toBe(3);
    expect(b[1].kind === "steps" && b[1].start).toBe(1);
    expect(b[2].kind === "bullets" && b[2].items.length).toBe(2);
  });

  it("keeps the first step number when a list starts later", () => {
    const b = toBlocks("4. Fourth\n5. Fifth");
    expect(b[0]).toMatchObject({ kind: "steps", start: 4 });
  });

  it("links only http and https, without trailing punctuation", () => {
    expect(inline("See https://hbelan.com/products/gown, then post.")).toEqual([
      { kind: "text", text: "See " },
      { kind: "link", href: "https://hbelan.com/products/gown", text: "https://hbelan.com/products/gown" },
      { kind: "text", text: ", then post." },
    ]);
    expect(inline("javascript:alert(1) and ftp://x")).toEqual([{ kind: "text", text: "javascript:alert(1) and ftp://x" }]);
  });

  it("returns nothing for an empty description", () => {
    expect(toBlocks("   \n\n")).toEqual([]);
  });
});
