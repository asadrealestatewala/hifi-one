import { describe, expect, it } from "vitest";
import { MAIL_MAX_ATTACHMENTS, MAIL_MAX_ATTACHMENT_BYTES, attachmentProblem } from "./mail-limits";

describe("attachmentProblem (checked in the browser before upload)", () => {
  it("accepts no files and files within the limits", () => {
    expect(attachmentProblem([])).toBeNull();
    expect(attachmentProblem([{ name: "a.pdf", size: MAIL_MAX_ATTACHMENT_BYTES }])).toBeNull();
  });
  it("refuses more files than allowed", () => {
    const many = Array.from({ length: MAIL_MAX_ATTACHMENTS + 1 }, (_, i) => ({ name: `f${i}.pdf`, size: 10 }));
    expect(attachmentProblem(many)).toMatch(/at most 5 files/);
  });
  it("refuses files that are too large together, saying how large they are", () => {
    const msg = attachmentProblem([{ name: "a.mp4", size: 20 * 1024 * 1024 }]);
    expect(msg).toMatch(/12 MB together/);
    expect(msg).toMatch(/20\.0 MB/);
  });
  it("ignores the empty entry an untouched file picker posts", () => {
    expect(attachmentProblem([{ name: "", size: 0 }])).toBeNull();
  });
});
