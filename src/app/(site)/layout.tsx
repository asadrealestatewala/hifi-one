import type { Metadata } from "next";
import localFont from "next/font/local";
import Link from "next/link";
import { COMPANY, EMAIL, PHONE, PHONE_HREF, SITE_URL, SOCIALS } from "./_content/site";
import { CookieSettingsLink } from "./_components/CookieConsent";
import { FirstTouchRecorder } from "./_components/FirstTouch";
import { GoogleTag } from "./_components/GoogleTag";
import { Icon } from "./_components/Icon";
import { SiteNav } from "./_components/SiteNav";
import "./site.css";

// The public website (hifimarketing.co): "/" for visitors and everything under /site. It shares only the root <html> with the ERP
// (theme script and base reset); its own styles are scoped under .hs so they never leak into the ERP screens.
const inter = localFont({
  src: "../../../public/site/vendor/google-fonts/s/inter/v20/UcC73FwrK3iLTeHuS_nVMrMxCp50SjIa1ZL7.woff2",
  weight: "100 900",
  display: "swap",
  variable: "--hs-font",
});

export const metadata: Metadata = {
  metadataBase: new URL(SITE_URL),
  title: { default: `${COMPANY} | Websites, social media, ads and CRM/ERP`, template: `%s | ${COMPANY}` },
  description: "HIFI Marketing & Technologies is a digital agency delivering websites, social media, ads management, CRM/ERP and design, with one-time website packages from AED 999.",
  // Same red H mark as the ERP and the Android app, so a phone that adds any page to its Home Screen gets the brand icon
  icons: {
    icon: [{ url: "/icons/favicon-32.png?v=3", sizes: "32x32", type: "image/png" }, { url: "/icons/icon-192.png?v=3", sizes: "192x192", type: "image/png" }],
    apple: [{ url: "/icons/apple-touch-icon.png?v=3", sizes: "180x180" }],
  },
  openGraph: { type: "website", siteName: COMPANY, locale: "en_US", images: [{ url: "/site/images/hero-poster.webp", width: 1280, height: 720 }] },
  twitter: { card: "summary_large_image" },
};

export default function SiteLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className={`hs ${inter.variable}`}>
      <GoogleTag />
      <FirstTouchRecorder />
      <a href="#main" className="hs-skip">Skip to content</a>
      <header className="hs-header">
        <div className="hs-container hs-header-inner">
          <Link href="/site" className="hs-logo" aria-label={`${COMPANY} home`}>
            HIFI <span>Marketing &amp; Technologies</span>
          </Link>
          <SiteNav />
        </div>
      </header>
      <main id="main" tabIndex={-1}>{children}</main>
      <footer className="hs-footer">
        <div className="hs-container hs-footer-grid">
          <div>
            <Link href="/site" className="hs-logo">HIFI <span>Marketing &amp; Technologies</span></Link>
            <p className="hs-muted">Websites, social media, ads management, CRM/ERP and design for growing businesses in Pakistan, the UAE, the UK and the US.</p>
            <ul className="hs-socials" aria-label="Social media">
              {SOCIALS.map((s) => (
                <li key={s.href}><a href={s.href} aria-label={s.label} rel="noopener" target="_blank"><Icon name={s.icon} size={18} /></a></li>
              ))}
            </ul>
          </div>
          <nav aria-label="Company">
            <h2>Company</h2>
            <ul>
              <li><Link href="/site/about">About us</Link></li>
              <li><Link href="/site/team">Our team</Link></li>
              <li><Link href="/site/careers">Careers</Link></li>
              <li><Link href="/site/blog">News &amp; media</Link></li>
              <li><Link href="/site/guides">Guides</Link></li>
            </ul>
          </nav>
          <nav aria-label="Services">
            <h2>Services</h2>
            <ul>
              <li><Link href="/site/services/website-development-company">Website development</Link></li>
              <li><Link href="/site/services/seo-services">SEO services</Link></li>
              <li><Link href="/site/services/social-media-marketing-agency">Social media marketing</Link></li>
              <li><Link href="/site/services/google-and-meta-ads-management">Google and Meta ads</Link></li>
              <li><Link href="/site/services/custom-crm-erp-development">CRM / ERP development</Link></li>
              <li><Link href="/site/solutions">Solutions</Link></li>
              <li><Link href="/site/us">For US businesses</Link></li>
              <li><Link href="/site/uk">For UK businesses</Link></li>
              <li><Link href="/site/pricing">Pricing</Link></li>
            </ul>
          </nav>
          <div>
            <h2>Get in touch</h2>
            <ul>
              <li><a href={`mailto:${EMAIL}`}><Icon name="mail" size={16} /> {EMAIL}</a></li>
              <li><a href={PHONE_HREF}><Icon name="phone" size={16} /> {PHONE}</a></li>
              <li><a href="/portal"><Icon name="building" size={16} /> Client portal</a></li>
              <li><Link href="/partners"><Icon name="briefcase" size={16} /> Hifi Partner Stack</Link></li>
              <li><a href="/login"><Icon name="user" size={16} /> Staff login</a></li>
              <li><Link href="/site/app"><Icon name="download" size={16} /> Get the app (Android)</Link></li>
            </ul>
          </div>
        </div>
        <div className="hs-container hs-footer-bottom">
          <p>&copy; 2026 {COMPANY}. All rights reserved.</p>
          <p><Link href="/site/privacy">Privacy policy</Link> · <Link href="/site/data-deletion">Data deletion</Link> · <CookieSettingsLink /></p>
        </div>
      </footer>
    </div>
  );
}
