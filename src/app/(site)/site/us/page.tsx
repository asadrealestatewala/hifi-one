import type { Metadata } from "next";
import { CtaBand, PageHero } from "../../_components/Blocks";
import { SeoCards } from "../../_components/SeoArticle";
import { usPages } from "../../_content/seo";

export const metadata: Metadata = {
  title: { absolute: "Software, Web and Marketing for US Businesses | HIFI" },
  description: "Software development, web development, social media, digital marketing, SEO and lead generation for US businesses, from HIFI's US office and delivery team.",
  alternates: { canonical: "/site/us" },
};

// The hub for US Clients: the US service pages first, then the guides written for them.
export default function UsPage() {
  return (
    <>
      <PageHero eyebrow="For US businesses" title="Software, websites and marketing for US businesses" intro="HIFI has a US office in St. Petersburg, Florida, and a delivery team in Pakistan. Tell us what you need and we will reply with a plan and a quote." />
      <section className="hs-section"><div className="hs-container"><h2 className="hs-h2" style={{ marginBottom: 16 }}>Services</h2><SeoCards pages={usPages("service")} level={3} /></div></section>
      <section className="hs-section hs-section-soft"><div className="hs-container"><h2 className="hs-h2" style={{ marginBottom: 16 }}>Guides</h2><SeoCards pages={usPages("guide")} level={3} /></div></section>
      <CtaBand title="Tell us what you need" text="Share your project or growth goal and we will reply with a plan and a quote." primary={{ href: "/site/contact?interest=services%20for%20a%20US%20business&utm_source=website&utm_medium=us-hub", label: "Get a quote" }} secondary={null} />
    </>
  );
}
