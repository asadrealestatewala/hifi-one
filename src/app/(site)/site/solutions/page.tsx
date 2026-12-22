import type { Metadata } from "next";
import { CtaBand, PageHero } from "../../_components/Blocks";
import { SeoCards } from "../../_components/SeoArticle";
import { seoPages } from "../../_content/seo";

export const metadata: Metadata = {
  title: "Solutions: real estate, car dealer, pharmacy, school and institute software",
  description: "Ready business software from HIFI: Agentify ERP for real estate, Velocity ERP for car dealers, Pharmivo for pharmacies, Campusly for schools and Edcora for schools, academies and institutes.",
  alternates: { canonical: "/site/solutions" },
};

export default function SolutionsPage() {
  return (
    <>
      <PageHero eyebrow="Solutions" title="Software built for your industry" intro="Five ready Solutions, each made for one kind of business in Pakistan and the Gulf. Book a demo of the one that fits you." />
      <section className="hs-section"><div className="hs-container"><SeoCards pages={seoPages("solution")} /></div></section>
      <CtaBand title="Not sure which Solution fits?" text="Tell us about your business and we will show you the right setup in a demo." primary={{ href: "/site/contact?interest=a%20Solution%20demo", label: "Book a demo" }} />
    </>
  );
}
