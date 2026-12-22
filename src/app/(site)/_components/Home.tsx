import Image from "next/image";
import { BrandLines } from "./BrandLines";
import Link from "next/link";
import { POSTS } from "../_content/blog";
import { JOBS } from "../_content/jobs";
import { COMPANY, PLAN_GROUPS, PLATFORMS, SOLUTIONS } from "../_content/site";
import { CtaBand, PlanCard, PostCard, SectionHead, ServiceCards, Stats, Testimonials } from "./Blocks";
import { HeroVideo } from "./HeroVideo";
import { Icon } from "./Icon";
import { organizationJsonLd } from "../_content/schema";

export const HOME_TITLE = `${COMPANY} | Websites, social media, ads and CRM/ERP`;

// The home page, served at "/" to visitors and at /site for everyone.
export function Home() {
  const websitePlans = PLAN_GROUPS[0];
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(organizationJsonLd()) }} />
      <section className="hs-hero">
        <BrandLines className="hs-lines-hero" />
        <div className="hs-container hs-hero-grid">
          <div>
            <span className="hs-eyebrow">Digital agency</span>
            <h1>We are digital design <em>creators</em></h1>
            <p className="lead">From concept to creation: websites, social media, ads and CRM/ERP systems that captivate audiences and grow your business.</p>
            <div className="hs-actions">
              <Link href="/site/contact" className="hs-btn">Get a free quote <Icon name="arrow" size={16} /></Link>
              <Link href="/site/services" className="hs-btn hs-btn-ghost">Explore our work</Link>
            </div>
            <ul className="hs-hero-points">
              <li><Icon name="check" size={16} /> Websites from AED 999</li>
              <li><Icon name="check" size={16} /> 500+ projects delivered</li>
              <li><Icon name="check" size={16} /> Offices in PK, UAE, UK, US</li>
            </ul>
          </div>
          <div className="hs-hero-media">
            <HeroVideo />
          </div>
        </div>
      </section>

      <section className="hs-platforms" aria-labelledby="platforms-title">
        <div className="hs-container">
          <p id="platforms-title">Platforms we build and run campaigns on</p>
          <ul>{PLATFORMS.map((p) => <li key={p}>{p}</li>)}</ul>
        </div>
      </section>

      <section className="hs-section">
        <div className="hs-container">
          <SectionHead eyebrow="Services" title="Explore what we can do for you" intro="Four practices, one team: we design, build, promote and automate." />
          <ServiceCards />
        </div>
      </section>

      <section className="hs-section" id="solutions">
        <div className="hs-container">
          <SectionHead eyebrow="Solutions" title="ERP Solutions for your industry" intro="Ready-made systems from HIFI for real estate, automobile, pharmacy, schools and institutes." />
          <div className="hs-grid hs-grid-3">
            {SOLUTIONS.map((s) => (
              <div key={s.name} className="hs-card">
                <span className={`hs-ico ${s.tone}`}><Icon name={s.icon} size={22} /></span>
                <h3>{s.name}</h3>
                <p className="hs-hint" style={{ marginBottom: 8 }}>For {s.forWho.toLowerCase()}</p>
                <p>{s.text}</p>
                <p style={{ marginTop: 12, display: "flex", gap: 16, flexWrap: "wrap" }}>
                  <Link className="hs-link" href={s.page}>Learn about {s.name} <Icon name="arrow" size={16} /></Link>
                  {s.href && <a className="hs-link-quiet" href={s.href} target="_blank" rel="noopener noreferrer">Visit site <Icon name="external" size={14} /></a>}
                </p>
              </div>
            ))}
          </div>
        </div>
      </section>

      <section className="hs-section hs-section-soft">
        <div className="hs-container hs-split">
          <div className="hs-split-media">
            <div className="hs-img-main"><Image src="/site/images/left.jpg" alt="The HIFI team's open-plan office" width={500} height={375} sizes="(max-width: 900px) 100vw, 560px" /></div>
            <div className="hs-img-float"><Image src="/site/images/right.webp" alt="A developer at work on code" width={600} height={400} sizes="(max-width: 900px) 52vw, 300px" /></div>
          </div>
          <div>
            <span className="hs-eyebrow">About us</span>
            <h2>We are leading digital transformation experts</h2>
            <p>At HIFI Marketing &amp; Technologies, we craft custom digital solutions that drive real business growth. From website design and development to social media management, CRM automation and targeted advertising, we tailor our services to your business and deliver measurable results.</p>
            <ul className="hs-checks">
              <li><Icon name="check" size={16} /> Idea, insight, solution: one team from strategy to launch</li>
              <li><Icon name="check" size={16} /> Clear one-time and monthly pricing in AED</li>
              <li><Icon name="check" size={16} /> A client portal to follow your projects, approvals and invoices</li>
            </ul>
            <div className="hs-actions" style={{ marginTop: 28 }}>
              <Link href="/site/about" className="hs-link">More about us <Icon name="arrow" size={16} /></Link>
              <Link href="/site/team" className="hs-link">Meet the team <Icon name="arrow" size={16} /></Link>
            </div>
          </div>
        </div>
      </section>

      <section className="hs-section-tight">
        <div className="hs-container">
          <h2 className="hs-sr">Our achievements</h2>
          <Stats />
        </div>
      </section>

      <section className="hs-section">
        <div className="hs-container">
          <SectionHead eyebrow="Client appreciation" title="What our Clients say" intro="In their own words, from the teams we work with." />
          <Testimonials />
        </div>
      </section>

      <section className="hs-section hs-section-soft">
        <div className="hs-container">
          <SectionHead eyebrow="Pricing" title="Website packages" intro="One-time project prices in AED. SEO, social media, ERP, CGI and design plans are on the pricing page." />
          <div className="hs-grid hs-grid-3">
            {websitePlans.plans.map((p) => <PlanCard key={p.name} plan={p} />)}
          </div>
          <p style={{ textAlign: "center", marginTop: 28 }}>
            <Link href="/site/pricing" className="hs-link">See all pricing plans <Icon name="arrow" size={16} /></Link>
          </p>
        </div>
      </section>

      <section className="hs-section">
        <div className="hs-container hs-grid hs-grid-2" style={{ alignItems: "stretch" }}>
          <div className="hs-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            <span className="hs-eyebrow">Careers</span>
            <h2 style={{ fontSize: 28, margin: 0 }}>Join a people-first team</h2>
            <p>{JOBS.length} open roles across development, design, marketing, finance and sales. Apply online in a few minutes.</p>
            <div className="hs-actions" style={{ marginTop: "auto" }}>
              <Link href="/site/careers/jobs" className="hs-btn">See open roles</Link>
              <Link href="/site/careers" className="hs-btn hs-btn-ghost">Life at HIFI</Link>
            </div>
          </div>
          {POSTS[0] && (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <span className="hs-eyebrow">Latest news</span>
              <PostCard post={POSTS[0]} headingLevel={3} stacked />
            </div>
          )}
        </div>
      </section>

      <section className="hs-section-tight" aria-labelledby="app-title">
        <div className="hs-container">
          <div className="hs-card" style={{ display: "flex", flexWrap: "wrap", gap: 24, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 320px", minWidth: 0 }}>
              <span className="hs-eyebrow">Mobile app</span>
              <h2 id="app-title" style={{ fontSize: 28, margin: "0 0 8px" }}>Hifi One, on your phone</h2>
              <p>One app for our team and our clients: tasks, attendance, projects, invoices and approvals. Free for Android.</p>
            </div>
            <Link href="/site/app" className="hs-btn"><Icon name="download" size={18} /> Get the app</Link>
          </div>
        </div>
      </section>

      <CtaBand />
    </>
  );
}
