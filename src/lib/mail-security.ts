// Warns the reader about received email that is probably fake: the sender's own domain did not confirm the email
// (SPF/DKIM/DMARC as recorded by the receiving server), or the email presents itself as a well-known company while it
// comes from somebody else's domain. This only adds a warning above the email; nothing is hidden, moved or deleted.

export type SenderCheck = { fromAddress: string; fromName?: string | null; replyTo?: string | null; subject: string; text: string; authResults?: string | null };

// Well-known companies whose names scam emails borrow, with the domains their real email comes from.
const BRANDS: { name: string; pattern: RegExp; domains: string[] }[] = [
  { name: "UPS", pattern: /\bUPS\b|united parcel service/, domains: ["ups.com"] },
  { name: "FedEx", pattern: /\bfed\s?ex\b/i, domains: ["fedex.com"] },
  { name: "DHL", pattern: /\bDHL\b/, domains: ["dhl.com", "dhl.de", "dhl.co.uk", "dhl.ae", "dhl.com.pk"] },
  { name: "Amazon", pattern: /\bamazon\b|\bprime video\b|\bamazon prime\b/i, domains: ["amazon.com", "amazon.co.uk", "amazon.ae", "amazon.de", "amazon.fi", "amazonses.com", "amazon.in"] },
  { name: "PayPal", pattern: /\bpaypal\b/i, domains: ["paypal.com", "paypal.co.uk"] },
  { name: "OpenAI", pattern: /\bopenai\b|\bchatgpt\b/i, domains: ["openai.com", "chatgpt.com"] },
  { name: "Microsoft", pattern: /\bmicrosoft\b|\boffice ?365\b|\boutlook\b/i, domains: ["microsoft.com", "office.com", "outlook.com", "live.com"] },
  { name: "Google", pattern: /\bgoogle\b|\bgmail\b/i, domains: ["google.com", "gmail.com", "youtube.com"] },
  { name: "Apple", pattern: /\bapple id\b|\bicloud\b|\bapple\b/i, domains: ["apple.com", "icloud.com"] },
  { name: "Meta", pattern: /\bfacebook\b|\binstagram\b|\bmeta business\b|\bwhatsapp\b/i, domains: ["facebook.com", "facebookmail.com", "meta.com", "instagram.com", "whatsapp.com"] },
  { name: "DocuSign", pattern: /\bdocu\s?sign\b/i, domains: ["docusign.net", "docusign.com"] },
  { name: "Netflix", pattern: /\bnetflix\b/i, domains: ["netflix.com"] },
  { name: "Binance", pattern: /\bbinance\b/i, domains: ["binance.com"] },
];

// Wording that asks the reader to pay, sign or hand over account details, usually in a hurry.
const PRESSURE = /\b(fee|fees|payment|pay now|customs|duty|held|on hold|release (your|the) (parcel|package|shipment)|action required|verify your (account|identity)|update your (billing|payment)|payment method|suspend|expire[sd]?|invoice|sign (it|the document)|overdue|unpaid|refund)\b/i;

const domainOf = (a: string) => (a.split("@")[1] ?? "").toLowerCase().trim();
const belongsTo = (domain: string, list: string[]) => list.some((d) => domain === d || domain.endsWith(`.${d}`));

// Reads "spf=pass", "dkim=fail", "dmarc=fail" out of an Authentication-Results header written by the receiving server.
export function authVerdicts(header: string | null | undefined): { spf?: string; dkim?: string; dmarc?: string } {
  if (!header) return {};
  const pick = (k: string) => new RegExp(`\\b${k}=([a-z]+)`, "i").exec(header)?.[1]?.toLowerCase();
  return { spf: pick("spf"), dkim: pick("dkim"), dmarc: pick("dmarc") };
}

// One or two plain sentences for the reader, or null when nothing looks wrong.
export function senderWarning(m: SenderCheck): string | null {
  const from = domainOf(m.fromAddress);
  const auth = authVerdicts(m.authResults);
  const reasons: string[] = [];
  const unverified = auth.dmarc === "fail" || (auth.spf !== undefined && /fail/.test(auth.spf) && auth.dkim !== "pass");
  if (unverified && from) reasons.push(`${from} did not confirm that this email came from it, so the sender may be pretending.`);
  // The company the email claims to be: its display name, its subject, or the opening of its text
  const claim = `${m.fromName ?? ""} ${m.fromAddress.split("@")[0]} ${m.subject} ${m.text.slice(0, 600)}`;
  const brand = BRANDS.find((b) => b.pattern.test(claim));
  const strongClaim = brand && (brand.pattern.test(`${m.fromName ?? ""} ${m.fromAddress.split("@")[0]}`) || brand.pattern.test(m.subject));
  if (brand && strongClaim && from && !belongsTo(from, brand.domains)) {
    if (PRESSURE.test(`${m.subject} ${m.text.slice(0, 2000)}`)) reasons.push(`It looks like an email from ${brand.name}, but it was sent from ${from}, which is not ${brand.name}.`);
  }
  if (!reasons.length) return null;
  const asks = PRESSURE.test(`${m.subject} ${m.text.slice(0, 2000)}`);
  return `${reasons.join(" ")}${asks ? " Do not pay, sign or sign in through its links; check with the company directly." : " Be careful with its links and attachments."}`;
}
