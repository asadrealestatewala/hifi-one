import type { Metadata } from "next";
import Image from "next/image";
import Link from "next/link";
import { BrandLines } from "../../_components/BrandLines";
import { SectionHead, Testimonials } from "../../_components/Blocks";
import { Icon } from "../../_components/Icon";
import { StrategyCallForm } from "../../_components/StrategyCallForm";
import { ASAD, CASE_YADEA, CERT_COUNT, CERT_GROUPS, DEGREE, EXPERIENCE, FAQ, HELP, PROOF, SECOND_RESULT, STEPS } from "../../_content/asad";
import { SITE_URL } from "../../_content/site";

const PATH = "/site/asad";

export const metadata: Metadata = {
  title: "Asad bin Zaman, Business and Marketing Consultant",
  description: "Engr Asad bin Zaman, CMO of Hifi Marketing and Technologies Asia: go-to-market strategy, sales funnels and lead generation systems. Marketing consultant to YADEA. Book a free strategy call.",
  alternates: { canonical: PATH },
  openGraph: { title: "Asad bin Zaman, Business and Marketing Consultant", description: "Go-to-market strategy, sales funnels and lead generation systems that deliver measurable growth. Book a free strategy call.", url: `${SITE_URL}${PATH}`, type: "profile", images: [{ url: ASAD.photo.src, width: ASAD.photo.width, height: ASAD.photo.height, alt: ASAD.name }] },
};

const jsonLd = {
  "@context": "https://schema.org",
  "@type": "ProfilePage",
  url: `${SITE_URL}${PATH}`,
  mainEntity: {
    "@type": "Person",
    name: "Asad bin Zaman",
    honorificPrefix: "Engr",
    jobTitle: ASAD.role,
    description: ASAD.title,
    image: `${SITE_URL}${encodeURI(ASAD.photo.src)}`,
    sameAs: [ASAD.linkedin],
    worksFor: { "@type": "Organization", name: "Hifi Marketing and Technologies", url: SITE_URL },
    alumniOf: { "@type": "CollegeOrUniversity", name: DEGREE.org },
    knowsAbout: HELP.map((h) => h.title),
    hasCredential: CERT_GROUPS.flatMap((g) => g.certs.map((c) => ({ "@type": "EducationalOccupationalCredential", name: c.name, url: c.href, recognizedBy: { "@type": "Organization", name: g.issuer } }))),
  },
};

export default function AsadPage() {
  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(jsonLd) }} />

      {/* Hero */}
      <section className="hs-page-hero hs-pro-hero">
        <BrandLines className="hs-lines-page" />
        <div className="hs-container hs-pro-hero-grid">
          <div>
            <span className="hs-eyebrow">{ASAD.title}</span>
            <h1>Turn your marketing into a predictable pipeline of Clients</h1>
            <p>I&apos;m {ASAD.name}, {ASAD.role}. I design go-to-market plans, sales funnels and lead generation systems for brands that need growth they can measure, including marketing consulting for YADEA, the Global No. 1 EV brand.</p>
            <div className="hs-actions">
              <a href="#book" className="hs-btn">Book a strategy call <Icon name="arrow" size={16} /></a>
              <a href="#results" className="hs-btn hs-btn-ghost">See the results</a>
            </div>
            <ul className="hs-pro-badges">
              <li><Icon name="globe" size={16} /> 10+ years of global experience</li>
              <li><Icon name="award" size={16} /> {CERT_COUNT} certifications</li>
              <li><Icon name="building" size={16} /> Former Marketing Head, Mercedes-Benz AG</li>
            </ul>
          </div>
          <figure className="hs-pro-photo">
            <Image src={ASAD.photo.src} alt={`${ASAD.name}, ${ASAD.role}`} width={ASAD.photo.width} height={ASAD.photo.height} sizes="(max-width: 900px) 70vw, 420px" priority />
            <figcaption>
              <strong>{ASAD.name}</strong>
              <span>{ASAD.role}</span>
              <a href={ASAD.linkedin} target="_blank" rel="noopener noreferrer" className="hs-link"><Icon name="linkedin" size={15} /> LinkedIn profile</a>
            </figcaption>
          </figure>
        </div>
      </section>

      {/* Proof strip */}
      <section className="hs-section-tight" id="results" aria-label="Results">
        <div className="hs-container">
          <ul className="hs-stats hs-pro-proof">
            {PROOF.map((p) => <li key={p.label} className="hs-stat"><strong>{p.value}</strong><span>{p.label}</span></li>)}
          </ul>
        </div>
      </section>

      {/* YADEA case study */}
      <section className="hs-section">
        <div className="hs-container">
          <SectionHead eyebrow={CASE_YADEA.eyebrow} title={CASE_YADEA.title} intro={CASE_YADEA.intro} />
          <div className="hs-pro-case">
            <div className="hs-card">
              <h3>What we did</h3>
              <ul className="hs-checks">
                {CASE_YADEA.did.map((d) => <li key={d}><Icon name="check" size={16} /> <span>{d}</span></li>)}
              </ul>
            </div>
            <div className="hs-card hs-pro-results">
              <h3>Results in three months</h3>
              <dl>
                {CASE_YADEA.results.map((r) => <div key={r.label}><dt>{r.label}</dt><dd>{r.value}</dd></div>)}
              </dl>
              <p className="hs-muted">{CASE_YADEA.next}</p>
            </div>
          </div>
          <Testimonials />
        </div>
      </section>

      {/* Second result */}
      <section className="hs-section hs-section-soft">
        <div className="hs-container hs-split hs-pro-kpi">
          <div>
            <span className="hs-eyebrow">Performance marketing</span>
            <h2 className="hs-h2">{SECOND_RESULT.title}</h2>
            <p>{SECOND_RESULT.text}</p>
          </div>
          <table className="hs-card hs-pro-table">
            <thead><tr><th scope="col">KPI</th><th scope="col">Target</th><th scope="col">Delivered</th></tr></thead>
            <tbody>
              {SECOND_RESULT.rows.map((r) => <tr key={r.label}><th scope="row">{r.label}</th><td>{r.target}</td><td><strong>{r.got}</strong></td></tr>)}
            </tbody>
          </table>
        </div>
      </section>

      {/* How I help */}
      <section className="hs-section">
        <div className="hs-container">
          <SectionHead eyebrow="How I help" title="Strategy you can act on, and a team to deliver it" intro="I work with founders and leadership teams on the parts of growth that decide revenue." />
          <div className="hs-grid hs-grid-3">
            {HELP.map((h) => (
              <div key={h.title} className="hs-card">
                <span className="hs-ico t-red"><Icon name={h.icon} size={22} /></span>
                <h3>{h.title}</h3>
                <p>{h.text}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How we work */}
      <section className="hs-section hs-section-soft">
        <div className="hs-container">
          <SectionHead eyebrow="How we work" title="From first call to measurable growth" />
          <ol className="hs-pro-steps">
            {STEPS.map((s, i) => (
              <li key={s.title} className="hs-card">
                <span className="hs-pro-step">{i + 1}</span>
                <h3>{s.title}</h3>
                <p>{s.text}</p>
              </li>
            ))}
          </ol>
          <p style={{ textAlign: "center", marginTop: 32 }}><a href="#book" className="hs-btn">Start with a free strategy call <Icon name="arrow" size={16} /></a></p>
        </div>
      </section>

      {/* Experience and qualifications */}
      <section className="hs-section">
        <div className="hs-container hs-pro-cv">
          <div>
            <SectionHead eyebrow="Experience" title="Where I've led marketing" left />
            <ol className="hs-pro-timeline">
              {EXPERIENCE.map((r) => (
                <li key={`${r.org}-${r.place}`}>
                  <h3>{r.title}</h3>
                  <p className="hs-pro-org"><strong>{r.org}</strong> · {r.place}{r.when ? <> · {r.when}</> : null}</p>
                  {r.points && <ul>{r.points.map((p) => <li key={p}>{p}</li>)}</ul>}
                </li>
              ))}
            </ol>
            <div className="hs-card hs-pro-degree">
              <span className="hs-ico t-blue"><Icon name="award" size={22} /></span>
              <div><h3>{DEGREE.title}</h3><p className="hs-muted">{DEGREE.org}</p></div>
            </div>
          </div>
          <div>
            <SectionHead eyebrow="Qualifications" title={`${CERT_COUNT} verified certifications`} intro="Every certificate links to its public credential." left />
            <div className="hs-pro-certs">
              {CERT_GROUPS.map((g) => (
                <div key={g.title} className="hs-card">
                  <span className="hs-chip">{g.issuer}</span>
                  <h3>{g.title}</h3>
                  <ul>
                    {g.certs.map((c) => (
                      <li key={c.name} className={c.lead ? "lead" : undefined}>
                        <a href={c.href} target="_blank" rel="noopener noreferrer">{c.name} <Icon name="external" size={13} /></a>
                        {c.note && <span className="hs-muted"> · {c.note}</span>}
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </div>
          </div>
        </div>
      </section>

      {/* FAQ + booking */}
      <section className="hs-section hs-section-soft" id="book">
        <div className="hs-container hs-split hs-pro-book">
          <div>
            <span className="hs-eyebrow">Book a strategy call</span>
            <h2 className="hs-h2">Let&apos;s find your fastest route to more Clients</h2>
            <p>Tell me what you want to grow. You will get an email with a link to pick a time that suits you.</p>
            <div className="hs-pro-faq">
              {FAQ.map((f) => (
                <details key={f.q}>
                  <summary>{f.q}</summary>
                  <p>{f.a}</p>
                </details>
              ))}
            </div>
            <p className="hs-muted" style={{ marginTop: 20 }}>Prefer to see the team first? <Link href="/site/team" className="hs-link">Meet the people behind the work</Link></p>
          </div>
          <div className="hs-card">
            <StrategyCallForm />
          </div>
        </div>
      </section>

      {/* Phone call bar */}
      <div className="hs-pro-bar">
        <span>Free 30-minute strategy call</span>
        <a href="#book" className="hs-btn hs-btn-sm">Book a call</a>
      </div>
    </>
  );
}
