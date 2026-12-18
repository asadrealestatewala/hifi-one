import { describe, expect, it } from "vitest";
import { authVerdicts, senderWarning } from "./mail-security";

const ups = { fromAddress: "support@ups.com", fromName: null, subject: "Your Parcel Is Held at Facility – Ref 1Z6VJMB81783800149", text: "UPS Payment Information\nUPS informs you that your shipment 357###160 is waiting for your action.\nFees to Pay: $79" };

describe("warning about fake senders", () => {
  it("reads the receiving server's verdicts", () => {
    expect(authVerdicts("receive.forge.rmta.net; spf=pass smtp.mailfrom=x@a.com; dkim=pass header.d=a.com; dmarc=pass header.from=a.com")).toEqual({ spf: "pass", dkim: "pass", dmarc: "pass" });
    expect(authVerdicts(null)).toEqual({});
  });

  it("warns when the sender's own domain did not confirm the email (a fake UPS payment request)", () => {
    const w = senderWarning({ ...ups, authResults: "mx; spf=fail smtp.mailfrom=bulk@vps.example; dkim=none; dmarc=fail header.from=ups.com" });
    expect(w).toMatch(/ups\.com did not confirm/);
    expect(w).toMatch(/Do not pay/);
  });

  it("warns when an email borrows a company's name and asks for money from another domain", () => {
    expect(senderWarning({ fromAddress: "ronshateinoivl@gmx.de", fromName: "Amazon Prime", subject: "Prime-tilaus – Virheellinen maksutapa", text: "Update your payment method" })).toMatch(/Amazon, but it was sent from gmx\.de/);
    expect(senderWarning({ fromAddress: "lori@intracusa.com", fromName: null, subject: "Invoice #773245 For Your Review", text: "Please review the invoice and sign it using DocuSign." })).toBeNull(); // DocuSign only in the text: not a claim to be DocuSign
    expect(senderWarning({ fromAddress: "billing@fedex-release.example", fromName: "FedEx", subject: "FedEx – Customs Fee Due", text: "Your FedEx shipment has been placed on hold." })).toMatch(/FedEx/);
  });

  it("stays quiet for genuine mail", () => {
    expect(senderWarning({ ...ups, authResults: "mx; spf=pass; dkim=pass header.d=ups.com; dmarc=pass header.from=ups.com" })).toBeNull();
    expect(senderWarning({ fromAddress: "noreply@caretta.cloud", fromName: "Caretta", subject: "Closing the loop on Campusly", text: "Last note.", authResults: "mx; spf=pass; dkim=pass; dmarc=pass" })).toBeNull();
    expect(senderWarning({ fromAddress: "calendar-notification@google.com", fromName: "Google Calendar", subject: "Invitation: payment review", text: "Join" })).toBeNull();
    expect(senderWarning({ fromAddress: "client@hbelan.example", fromName: "HB Elan", subject: "Invoice payment done", text: "Paid via bank." })).toBeNull();
  });
});
