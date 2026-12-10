import { describe, expect, it } from "vitest";
import { findContactUrl, findEmails, isBusinessEmail } from "./website-emails";
import { parsePlaces, parseReviews } from "./places";

describe("emails on a business website", () => {
  it("finds mailto links first, then written addresses, own domain first, without duplicates", () => {
    const html = `<p>Write to Info@Clinic.pk or <a href="mailto:bookings@clinic.pk?subject=Hi">book</a>. Owner: dr.ali@gmail.com. Again info@clinic.pk.</p>`;
    expect(findEmails(html, "https://www.clinic.pk/")).toEqual(["bookings@clinic.pk", "info@clinic.pk", "dr.ali@gmail.com"]);
  });
  it("reads addresses written with HTML entities", () => {
    expect(findEmails("Mail: hello&#64;shop.co.uk", "https://shop.co.uk")).toEqual(["hello@shop.co.uk"]);
  });
  it("ignores image names, platform mailboxes, placeholders and no-reply addresses", () => {
    const html = `<img src="logo@2x.png"> abc123@sentry.wixpress.com you@example.com noreply@clinic.pk name@domain.com 4f1a2b3c4d5e6f708192a3b4@sentry.io`;
    expect(findEmails(html, "https://clinic.pk")).toEqual([]);
    expect(isBusinessEmail("sales@clinic.pk")).toBe(true);
  });
  it("keeps at most five", () => {
    const html = Array.from({ length: 8 }, (_, i) => `a${i}@shop.pk`).join(" ");
    expect(findEmails(html, "https://shop.pk")).toHaveLength(5);
  });
  it("finds the contact page on the same site only", () => {
    const html = `<a href="https://facebook.com/contact">fb</a><a href="/about-us">About</a><a href="/pages/contact-us#form">Contact us</a><a href="mailto:x@y.pk">mail</a>`;
    expect(findContactUrl(html, "https://clinic.pk/")).toBe("https://clinic.pk/pages/contact-us");
    expect(findContactUrl(`<a href="/reach">Get in touch</a>`, "https://clinic.pk/")).toBe("https://clinic.pk/reach");
    expect(findContactUrl(`<a href="https://other.pk/contact">Contact</a>`, "https://clinic.pk/")).toBeNull();
  });
});

describe("Google reviews", () => {
  it("keeps author, rating, text and time, skips reviews with no words, at most five", () => {
    const raw = [
      { rating: 5, text: { text: "  Great   doctor,\nvery kind " }, authorAttribution: { displayName: "Sara K" }, relativePublishTimeDescription: "a month ago", publishTime: "2026-11-01T10:00:00Z" },
      { rating: 1 },
      ...Array.from({ length: 6 }, (_, i) => ({ rating: 4, originalText: { text: `Fine ${i}` } })),
    ];
    const r = parseReviews(raw);
    expect(r).toHaveLength(5);
    expect(r[0]).toEqual({ author: "Sara K", rating: 5, text: "Great doctor, very kind", when: "a month ago", publishedAt: "2026-11-01T10:00:00Z" });
    expect(r[1].author).toBe("A Google user");
  });
  it("comes through parsePlaces", () => {
    const page = parsePlaces({ places: [{ id: "p1", displayName: { text: "Clinic" }, reviews: [{ rating: 3, text: { text: "Slow" }, authorAttribution: { displayName: "Ali" } }] }] });
    expect(page.places[0].reviews).toEqual([{ author: "Ali", rating: 3, text: "Slow", when: null, publishedAt: null }]);
  });
});
