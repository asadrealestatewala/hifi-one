import { describe, expect, it } from "vitest";
import { cleanPostedUrl, isLate, parseDate, parseTime, planRowsFromSheet, postTypeOf, stageOf, weekBefore, CLIENT_STAGE_LABEL } from "./content-plan";

describe("content plan stages", () => {
  it("reads Planned until a file is added, then Created, and the review statuses as the client's stages", () => {
    expect(stageOf("DRAFT", false)).toBe("PLANNED");
    expect(stageOf("DRAFT", true)).toBe("CREATED");
    expect(stageOf("INTERNAL_REVIEW", true)).toBe("CREATED");
    expect(stageOf("CLIENT_REVIEW", true)).toBe("WITH_CLIENT");
    expect(stageOf("CHANGES_REQUESTED", true)).toBe("CHANGES");
    expect(stageOf("SCHEDULED", true)).toBe("SCHEDULED");
    expect(stageOf("PUBLISHED", false)).toBe("POSTED");
    expect(CLIENT_STAGE_LABEL.PLANNED).toBe(CLIENT_STAGE_LABEL.CREATED); // the client does not see drafts judged
  });

  it("flags a post late only after its due date while it is still with us", () => {
    expect(isLate({ status: "DRAFT", dueDate: "2026-12-10" }, "2026-12-11")).toBe(true);
    expect(isLate({ status: "DRAFT", dueDate: "2026-12-11" }, "2026-12-11")).toBe(false);
    expect(isLate({ status: "CHANGES_REQUESTED", dueDate: "2026-12-01" }, "2026-12-11")).toBe(true);
    expect(isLate({ status: "CLIENT_REVIEW", dueDate: "2026-12-01" }, "2026-12-11")).toBe(false);
    expect(isLate({ status: "DRAFT", dueDate: null }, "2026-12-11")).toBe(false);
  });

  it("accepts only https links to a live post", () => {
    expect(cleanPostedUrl(" https://www.instagram.com/p/abc/ ")).toBe("https://www.instagram.com/p/abc/");
    expect(cleanPostedUrl("")).toBeNull();
    expect(() => cleanPostedUrl("http://insecure.test/x")).toThrow(/https/);
    expect(() => cleanPostedUrl("javascript:alert(1)")).toThrow();
    expect(() => cleanPostedUrl("https://x.test/" + "a".repeat(600))).toThrow();
  });
});

describe("reading a plan sheet", () => {
  it("parses dates, times and post types the way the plan writes them", () => {
    expect(parseDate("2027-01-24")).toBe("2027-01-24");
    expect(parseDate("24 Jan 2027")).toBe("2027-01-24");
    expect(parseDate("24/01/2027")).toBe("2027-01-24");
    expect(parseDate("31/02/2027")).toBeNull();
    expect(parseTime("9:00 PM")).toBe("21:00");
    expect(parseTime("12:30 am")).toBe("00:30");
    expect(parseTime("13:00")).toBe("13:00");
    expect(parseTime("noon")).toBeNull();
    expect(postTypeOf("Static", "Carousel")).toBe("CAROUSEL");
    expect(postTypeOf("Reel", "Reel")).toBe("REEL");
    expect(postTypeOf("Static", "Single image")).toBe("STATIC");
    expect(weekBefore("2027-01-03")).toBe("2026-12-27");
  });

  const sheet = [
    ["HB Elan plan · notes line"],
    [],
    ["#", "Publish date", "Day", "Time (PKT)", "Type", "Format", "Product", "Idea", "On-screen text", "Caption first line", "Drive folder", "Folder link", "Used in ads", "Send to Client by", "Production status"],
    ["1", "2027-01-10", "Sun", "9:00 PM", "Reel", "Reel", "TRIO-002 Sunehri Chandni", "Golden hour reel: re-edit of clips", "Rs 9,000 | COD", "Gold for the evening", "Dresses > TRIO-002", "https://drive.google.com/drive/folders/abc", "Broad W4", "2027-01-03", "Not started"],
    ["2", "2027-01-11", "Mon", "1:00 PM", "Static", "Carousel", "DUO-001 Mor Pankh", "Teal close-ups", "", "", "", '=HYPERLINK("https://drive.google.com/drive/folders/def","Open")', "", "", ""],
    ["3", "soon", "", "", "Static", "", "Something", "", "", "", "", "", "", "", ""],
    ["4", "2027-01-12", "", "25 PM", "Static", "", "Bad time", "", "", "", "", "", "", "", ""],
    ["", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
    ["Total", "", "", "", "", "", "", "", "", "", "", "", "", "", ""],
  ];

  it("finds the heading row under notes and makes one post per row with a brief, link and due date", () => {
    const { rows, errors } = planRowsFromSheet(sheet);
    expect(rows).toHaveLength(2);
    expect(rows[0]).toMatchObject({
      line: 4, ref: "2027-01-10#21:00:trio 002 sunehri chandni", plannedDate: "2027-01-10", plannedTime: "21:00", postType: "REEL", title: "TRIO-002 Sunehri Chandni · Golden hour reel",
      copy: "Gold for the evening", sampleUrl: "https://drive.google.com/drive/folders/abc", dueDate: "2027-01-03",
    });
    expect(rows[0].brief).toContain("Drive folder: Dresses > TRIO-002");
    expect(rows[0].brief).toContain("Used in ads: Broad W4");
    // no caption: the title stands in; no due date: one week before; a HYPERLINK formula still gives the link
    expect(rows[1]).toMatchObject({ postType: "CAROUSEL", copy: "DUO-001 Mor Pankh · Teal close-ups", dueDate: "2027-01-04", sampleUrl: "https://drive.google.com/drive/folders/def" });
    expect(errors.map((e) => e.line)).toEqual([6, 7]);
  });

  it("refuses a sheet without the needed headings", () => {
    expect(() => planRowsFromSheet([["Name", "Amount"], ["x", "1"]])).toThrow(/Publish date/);
  });
});
