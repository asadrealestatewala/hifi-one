import type { Metadata } from "next";
import { CtaBand, PageHero } from "../../_components/Blocks";
import { SeoCards } from "../../_components/SeoArticle";
import { seoPages } from "../../_content/seo";

export const metadata: Metadata = {
  title: "Guides for business owners: software, websites and marketing",
  description: "Practical guides on choosing business software, ERP and CRM, websites, SEO and ads for businesses in Pakistan and the UAE.",
  alternates: { canonical: "/site/guides" },
};

export default function GuidesPage() {
  return (
    <>
      <PageHero eyebrow="Guides" title="Practical guides for growing businesses" intro="Straight answers on business software, websites, SEO and ads, written for owners in Pakistan and the Gulf." />
      <section className="hs-section"><div className="hs-container"><SeoCards pages={seoPages("guide")} /></div></section>
      <CtaBand title="Want this done for you?" text="Tell us what you need and we will reply with a plan and a quote." />
    </>
  );
}
