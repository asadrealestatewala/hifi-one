import type { Metadata } from "next";
import { CtaBand, PageHero, PlanCard } from "../../_components/Blocks";
import { UK_WEBSITE_PLANS } from "../../_content/site";
import { SeoCards } from "../../_components/SeoArticle";
import { ukPages } from "../../_content/seo";

export const metadata: Metadata = {
  title: { absolute: "Websites, SEO and Lead Generation for UK Businesses | HIFI" },
  description: "Website design from £119, SEO, social media, Google Ads, lead generation and software for UK businesses, from HIFI's Milton Keynes office and delivery team.",
  alternates: { canonical: "/site/uk", languages: { "en-GB": "/site/uk", "en-US": "/site/us", "x-default": "/site/us" } },
  openGraph: { locale: "en_GB" },
};

// The hub for UK Clients: website plans in pounds, the UK service pages, then the guides written for them.
export default function UkPage() {
  return (
    <>
      <PageHero eyebrow="For UK businesses" title="Websites, marketing and software for UK businesses" intro="HIFI has a UK office in Milton Keynes and a delivery team in Pakistan. Tell us what you need and we will reply with a plan and a fixed quote in pounds." />
      <section className="hs-section" id="pricing" aria-labelledby="uk-pricing">
        <div className="hs-container">
          <h2 id="uk-pricing" className="hs-h2" style={{ marginBottom: 8 }}>Website plans in pounds</h2>
          <p className="hs-muted" style={{ marginBottom: 20 }}>One-time project prices. SEO, social media, ads and software are quoted to your scope. UK office: Unit 7 Pristine Business Park, Newport Rd, Woburn Sands, Milton Keynes, MK17 8UD.</p>
          <div className="hs-grid hs-grid-4">{UK_WEBSITE_PLANS.map((p) => <PlanCard key={p.name} plan={p} />)}</div>
        </div>
      </section>
      <section className="hs-section"><div className="hs-container"><h2 className="hs-h2" style={{ marginBottom: 16 }}>Services</h2><SeoCards pages={ukPages("service")} level={3} /></div></section>
      <section className="hs-section hs-section-soft"><div className="hs-container"><h2 className="hs-h2" style={{ marginBottom: 16 }}>Guides</h2><SeoCards pages={ukPages("guide")} level={3} /></div></section>
      <CtaBand title="Tell us what you need" text="Share your project or growth goal and we will reply with a plan and a fixed quote in pounds." primary={{ href: "/site/contact?interest=services%20for%20a%20UK%20business&utm_source=website&utm_medium=uk-hub", label: "Get a quote" }} secondary={null} />
    </>
  );
}
