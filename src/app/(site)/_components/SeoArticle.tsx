import Link from "next/link";
import { COMPANY, SITE_URL } from "../_content/site";
import { counterpart, guidesFor, modifiedOn, publishedOn, seoHref, solutionPage, SOLUTION_NAMES, ukPages, usPages, type SeoPage } from "../_content/seo";
import { ORG_REF } from "../_content/schema";
import { CtaBand, PageHero } from "./Blocks";
import { Icon } from "./Icon";

const updated = (iso: string) => new Date(`${iso}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "UTC" });

const SECTION = { solution: { label: "Solutions", href: "/site/solutions" }, service: { label: "Services", href: "/site/services" }, guide: { label: "Guides", href: "/site/guides" } } as const;

// The contact form link for a page: pre-fills "I'm interested in ..." so the lead shows what the visitor was reading.
export function contactHref(p: SeoPage) {
  const interest = p.kind === "solution" && p.solution ? SOLUTION_NAMES[p.solution] : p.h1;
  return `/site/contact?interest=${encodeURIComponent(interest.slice(0, 80))}&utm_source=website&utm_medium=${p.kind}&utm_campaign=${encodeURIComponent(p.slug)}`;
}

// A US page and its UK twin point at each other, so each country is shown its own page
function hreflang(p: SeoPage) {
  const twin = counterpart(p);
  if (!twin) return {};
  const [uk, us] = p.market === "uk" ? [p, twin] : [twin, p];
  return { languages: { "en-GB": seoHref(uk), "en-US": seoHref(us), "x-default": seoHref(us) } };
}

export function seoMetadata(p: SeoPage) {
  return {
    title: { absolute: p.metaTitle },
    description: p.metaDescription,
    keywords: p.keywords,
    alternates: { canonical: seoHref(p), ...hreflang(p) },
    openGraph: { type: p.kind === "guide" ? "article" : "website", title: p.metaTitle, description: p.metaDescription, url: seoHref(p), ...(p.kind === "guide" ? { publishedTime: publishedOn(p) } : {}), locale: p.market === "uk" ? "en_GB" : "en_US" },
  } as const;
}

function jsonLd(p: SeoPage) {
  const url = `${SITE_URL}${seoHref(p)}`;
  const org = ORG_REF;
  const main =
    p.kind === "solution"
      ? { "@type": "SoftwareApplication", name: SOLUTION_NAMES[p.solution ?? ""] ?? p.h1, applicationCategory: "BusinessApplication", operatingSystem: "Web", description: p.metaDescription, url, provider: org }
      : p.kind === "service"
        ? { "@type": "Service", name: p.h1, description: p.metaDescription, url, provider: org, areaServed: p.market === "us" ? ["United States"] : p.market === "uk" ? ["United Kingdom"] : ["Pakistan", "United Arab Emirates", "United Kingdom", "United States"] }
        : { "@type": "Article", headline: p.h1, description: p.metaDescription, datePublished: publishedOn(p), dateModified: modifiedOn(p), mainEntityOfPage: url, author: org, publisher: org };
  return [
    { "@context": "https://schema.org", ...main },
    { "@context": "https://schema.org", "@type": "FAQPage", mainEntity: p.faqs.map((f) => ({ "@type": "Question", name: f.question, acceptedAnswer: { "@type": "Answer", text: f.answer } })) },
    { "@context": "https://schema.org", "@type": "BreadcrumbList", itemListElement: [
      { "@type": "ListItem", position: 1, name: "Home", item: `${SITE_URL}/site` },
      { "@type": "ListItem", position: 2, name: SECTION[p.kind].label, item: `${SITE_URL}${SECTION[p.kind].href}` },
      { "@type": "ListItem", position: 3, name: p.h1, item: url },
    ] },
  ];
}

// One Solution, service or guide page: hero, sections, FAQs (also as FAQPage schema), related links and a call to action.
export function SeoArticle({ page: p }: { page: SeoPage }) {
  const contact = contactHref(p);
  const solution = p.kind === "guide" && p.solution ? solutionPage(p.solution) : undefined;
  const related = (p.solution ? guidesFor(p.solution) : p.market === "us" ? usPages("guide").concat(usPages("service")) : p.market === "uk" ? ukPages("guide").concat(ukPages("service")) : []).filter((g) => g.slug !== p.slug).slice(0, 4);
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd(p)) }} />
      <PageHero eyebrow={p.kind === "solution" ? SOLUTION_NAMES[p.solution ?? ""] : p.market === "us" ? "For US businesses" : p.market === "uk" ? "For UK businesses" : SECTION[p.kind].label} title={p.h1} intro={p.intro} crumbs={[{ href: SECTION[p.kind].href, label: SECTION[p.kind].label }]}>
        <div className="hs-actions" style={{ marginTop: 24 }}>
          <Link href={contact} className="hs-btn">{p.kind === "solution" ? "Book a demo" : "Talk to our team"} <Icon name="arrow" size={16} /></Link>
          {solution && <Link href={seoHref(solution)} className="hs-btn hs-btn-ghost">See {SOLUTION_NAMES[p.solution ?? ""]}</Link>}
        </div>
        <p className="hs-muted" style={{ marginTop: 16, fontSize: 14 }}>By the {COMPANY} team · Updated <time dateTime={modifiedOn(p)}>{updated(modifiedOn(p))}</time></p>
      </PageHero>
      <section className="hs-section">
        <article className="hs-container hs-article">
          <div className="hs-prose">
            {p.sections.map((s) => (
              <section key={s.heading}>
                <h2>{s.heading}</h2>
                {s.paragraphs.map((t, i) => <p key={i}>{t}</p>)}
                {s.bullets.length > 0 && <ul>{s.bullets.map((b, i) => <li key={i}>{b}</li>)}</ul>}
              </section>
            ))}
          </div>
          {p.faqs.length > 0 && (
            <section aria-labelledby="faq-title" style={{ marginTop: 48 }}>
              <h2 id="faq-title" className="hs-h2" style={{ marginBottom: 16 }}>Frequently asked questions</h2>
              <div className="hs-faq">
                {p.faqs.map((f) => (
                  <details key={f.question}>
                    <summary>{f.question}</summary>
                    <p>{f.answer}</p>
                  </details>
                ))}
              </div>
            </section>
          )}
          {related.length > 0 && (
            <nav aria-labelledby="related-title" style={{ marginTop: 48 }}>
              <h2 id="related-title" className="hs-h2" style={{ marginBottom: 16 }}>{p.market === "us" ? "More for US businesses" : p.market === "uk" ? "More for UK businesses" : "Related guides"}</h2>
              <ul className="hs-grid hs-grid-2" style={{ listStyle: "none", padding: 0, margin: 0 }}>
                {related.map((g) => <li key={g.slug} className="hs-card"><h3><Link href={seoHref(g)}>{g.h1}</Link></h3><p className="hs-muted">{g.metaDescription}</p></li>)}
              </ul>
            </nav>
          )}
        </article>
      </section>
      <CtaBand title={p.ctaTitle} text={p.ctaText} primary={{ href: contact, label: p.kind === "solution" ? "Book a demo" : "Talk to our team" }} secondary={p.kind === "solution" ? { href: "/site/solutions", label: "All Solutions" } : { href: "/site/pricing", label: "See pricing" }} />
    </>
  );
}

// A list of Solution, service or guide pages as cards.
export function SeoCards({ pages, level = 2 }: { pages: SeoPage[]; level?: 2 | 3 }) {
  const H = level === 2 ? "h2" : "h3";
  return (
    <ul className="hs-grid hs-grid-2" style={{ listStyle: "none", padding: 0, margin: 0 }}>
      {pages.map((g) => (
        <li key={g.slug} className="hs-card">
          <H style={{ fontSize: 20, margin: "0 0 8px" }}><Link href={seoHref(g)}>{g.h1}</Link></H>
          <p className="hs-muted">{g.metaDescription}</p>
          <p style={{ marginTop: 12 }}><Link href={seoHref(g)} className="hs-link" aria-hidden="true" tabIndex={-1}>Read more <Icon name="arrow" size={16} /></Link></p>
        </li>
      ))}
    </ul>
  );
}
