// The company as schema.org data, so search engines and AI answer engines connect the website, the offices and the social profiles
// to one organisation. Built from the website's own facts (site.ts); the other pages refer to it by its @id.
import { COMPANY, EMAIL, OFFICES, PHONE, SITE_URL, SOCIALS } from "./site";

export const ORG_ID = `${SITE_URL}/#organization`;
const COUNTRY: Record<string, string> = { Pakistan: "PK", "United States": "US", "United Kingdom": "GB", "United Arab Emirates": "AE" };

export const ORG_REF = { "@type": "Organization", "@id": ORG_ID, name: COMPANY, url: SITE_URL } as const;

export function organizationJsonLd() {
  return [
    {
      "@context": "https://schema.org",
      "@type": "Organization",
      "@id": ORG_ID,
      name: COMPANY,
      alternateName: "Hifi Marketing",
      url: SITE_URL,
      logo: `${SITE_URL}/site/icons/icon-512.png`,
      email: EMAIL,
      telephone: PHONE,
      sameAs: SOCIALS.map((s) => s.href),
      areaServed: Object.keys(COUNTRY).map((name) => ({ "@type": "Country", name })),
      knowsAbout: ["Website development", "Search engine optimization", "Social media marketing", "Google Ads", "Meta Ads", "Lead generation", "CRM and ERP software"],
      address: OFFICES.map((o) => ({ "@type": "PostalAddress", streetAddress: o.lines.join(", "), addressCountry: COUNTRY[o.region] ?? o.region, name: `${o.region} ${o.kind.toLowerCase()}` })),
      contactPoint: [{ "@type": "ContactPoint", contactType: "sales", email: EMAIL, telephone: PHONE, availableLanguage: ["English", "Urdu"], areaServed: Object.values(COUNTRY) }],
    },
    { "@context": "https://schema.org", "@type": "WebSite", "@id": `${SITE_URL}/#website`, url: SITE_URL, name: COMPANY, publisher: { "@id": ORG_ID }, inLanguage: "en" },
  ];
}
