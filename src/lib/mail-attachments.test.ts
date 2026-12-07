import { describe, expect, it } from "vitest";
import { MailError } from "./mailer";
import { MAIL_MAX_ATTACHMENTS, MAIL_MAX_ATTACHMENT_BYTES, checkAttachments } from "./mailboxes";

const pdf = (n = 20) => Buffer.concat([Buffer.from("%PDF-1.7\n"), Buffer.alloc(n)]);

describe("mailbox email attachments", () => {
  it("accepts a real PDF and names its type from the contents", () => {
    expect(checkAttachments([{ name: "Invoice 1086166.pdf", bytes: pdf() }])).toEqual([{ filename: "Invoice 1086166.pdf", content: pdf(), contentType: "application/pdf" }]);
  });
  it("allows no attachments", () => {
    expect(checkAttachments([])).toEqual([]);
  });
  it("refuses programs, wrong contents and unknown types", () => {
    expect(() => checkAttachments([{ name: "a.pdf", bytes: Buffer.from("MZ......") }])).toThrow(MailError);
    expect(() => checkAttachments([{ name: "a.pdf", bytes: Buffer.from("hello") }])).toThrow(/do not match/);
    expect(() => checkAttachments([{ name: "a.exe", bytes: Buffer.from("hello") }])).toThrow(/not allowed/);
    expect(() => checkAttachments([{ name: "page.html", bytes: Buffer.from("<html>") }])).toThrow(/not allowed/);
  });
  it("limits the number of files and their total size", () => {
    const many = Array.from({ length: MAIL_MAX_ATTACHMENTS + 1 }, (_, i) => ({ name: `f${i}.pdf`, bytes: pdf() }));
    expect(() => checkAttachments(many)).toThrow(/at most/);
    const half = Math.ceil(MAIL_MAX_ATTACHMENT_BYTES / 2);
    expect(() => checkAttachments([{ name: "a.pdf", bytes: pdf(half) }, { name: "b.pdf", bytes: pdf(half) }])).toThrow(/MB together/);
  });
});
