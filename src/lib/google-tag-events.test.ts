import { describe, expect, it, vi } from "vitest";
import { trackLead } from "./google-tag-events";

describe("counting a website lead in Analytics", () => {
  it("sends the form and topic only", () => {
    const gtag = vi.fn();
    trackLead("contact", "SEO", { gtag });
    expect(gtag).toHaveBeenCalledWith("event", "generate_lead", { form: "contact", topic: "SEO" });
  });
  it("does not count a job enquiry", () => {
    const gtag = vi.fn();
    trackLead("contact", "Careers", { gtag });
    expect(gtag).not.toHaveBeenCalled();
  });
  it("never breaks the form when the tag is missing or fails", () => {
    expect(() => trackLead("contact", "SEO", {})).not.toThrow();
    expect(() => trackLead("contact", "SEO", { gtag: () => { throw new Error("blocked"); } })).not.toThrow();
  });
});
