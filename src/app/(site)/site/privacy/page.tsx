import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "../../_components/Blocks";
import { COMPANY, PHONE, PHONE_HREF } from "../../_content/site";

export const metadata: Metadata = {
  title: "Privacy policy",
  description: `How ${COMPANY} handles the information you send through this website, the Hifi One app and the social media accounts our clients connect for publishing.`,
  alternates: { canonical: "/site/privacy" },
};

export default function PrivacyPage() {
  return (
    <>
      <PageHero eyebrow="Legal" title="Privacy policy" intro="Last updated 11 December 2026" />
      <section className="hs-section">
        <div className="hs-container hs-prose" style={{ maxWidth: 760 }}>
          <h2>Who we are</h2>
          <p>{COMPANY} (&ldquo;we&rdquo;) runs this website and Hifi One, the software our team uses to plan, approve and publish our clients&rsquo; social media content.</p>

          <h2>What we collect on this website</h2>
          <p>When you send the contact, quote, partner or job application forms, we receive what you type in them (such as your name, email address, phone number, company and message) and any file you attach. We use it only to answer you or to consider your application. We do not sell it.</p>
          <p>To know which search engine, AI assistant or website led you to us, your browser remembers the name of the site that sent you (not the page, so not what you searched for) and the first page you opened here, for up to 90 days. It stays in your browser and is sent to us only together with a form you choose to submit, along with your device&rsquo;s time zone so we can reply at a sensible hour. You can clear it at any time by clearing this site&rsquo;s data in your browser.</p>

          <h2 id="cookies">Cookies and Google Analytics</h2>
          <p>We use Google Analytics, through Google Tag Manager, to count visits and to see which pages and searches lead people to contact us. It sets cookies in your browser and gives it a random identifier. When you send a form, it also records that a form was sent, never what you typed in it.</p>
          <p>If you visit from the UK or Europe, we ask first: Google Analytics and the remembered first visit described above are only used after you choose &ldquo;Accept&rdquo;. If you choose &ldquo;Reject&rdquo;, neither is used. Elsewhere they are on by default. Wherever you are, you can change your choice at any time with &ldquo;Cookie settings&rdquo; at the bottom of every page; we ask again after six months. Your choice is kept in your browser.</p>

          <h2>The Hifi One app</h2>
          <p>Our staff, clients, partners and vendors can use the Hifi One app for Android (and the website added to an iPhone&rsquo;s Home Screen). Only people we gave an account can sign in. The app works with:</p>
          <ul>
            <li><strong>Your account:</strong> your name, email address, phone number and role, which we already hold to give you the account.</li>
            <li><strong>Your work in Hifi One:</strong> tasks, projects, approvals, requests, leave, expenses, visits and emails in the company mailboxes you belong to. This is the same information you see on the website.</li>
            <li><strong>Location, only at one moment:</strong> when a field agent saves a business visit, or someone clocks in from outside the office, the app reads the phone&rsquo;s location once and saves it with that visit or attendance record. The app does not track you between those moments or in the background.</li>
            <li><strong>Camera and photos, only when you choose:</strong> pictures you take or pick for a visit, task, request or receipt.</li>
            <li><strong>Alerts:</strong> a code that lets us send notifications to your phone, deleted when you sign out.</li>
            <li><strong>Screen sharing, only when you allow it:</strong> on a company phone, a colleague helping you can ask to see your screen; nothing is shared unless you press Allow, and you can stop at any time.</li>
          </ul>
          <p>To let you keep working without internet, the app keeps a copy of your recent screens and the things you did offline on your phone until they are sent; signing out removes them. Everything travels over an encrypted connection (HTTPS). The app has no advertising and no third-party tracking, and we never sell this information.</p>

          <h2>Facebook and Instagram accounts our clients connect</h2>
          <p>A client, or someone who manages their Facebook Page, can connect the Page and its linked Instagram professional account to Hifi One by signing in with Facebook. From Meta we then receive:</p>
          <ul>
            <li>the names and IDs of the Pages they chose to share, and the linked Instagram account&rsquo;s ID, name and username;</li>
            <li>an access token for each Page, which lets us publish to it.</li>
          </ul>
          <p>We use this only to publish posts that the client has approved in Hifi One, to add the first comment they wrote, and to read back the link to each published post so the client can see it. We do not read messages, followers&rsquo; personal information or ads data, and we do not post anything the client has not approved.</p>
          <p>Access tokens are stored encrypted, are never shown to anyone, and are deleted when the account is disconnected.</p>

          <h2>Who can see it</h2>
          <p>Only our staff who manage the client&rsquo;s content, and the client&rsquo;s own users in their Hifi One portal. We share data with service providers only as needed to run the service (hosting, email delivery) and with Meta when we publish on the client&rsquo;s behalf.</p>

          <h2>How long we keep it</h2>
          <p>Form messages are kept while we deal with your enquiry and for our business records. Connected account details are kept while the client uses our publishing service and are deleted when the account is disconnected or on request.</p>

          <h2>Your choices</h2>
          <p>You can ask us to see, correct or delete information about you, including your Hifi One account; see the <Link href="/site/data-deletion">data deletion page</Link>. To remove a connected Facebook or Instagram account and its data, follow the steps on our <Link href="/site/data-deletion">data deletion page</Link>.</p>

          <h2>Contact</h2>
          <p>Write to us through the <Link href="/site/contact">contact page</Link> or call <a href={PHONE_HREF}>{PHONE}</a>.</p>
        </div>
      </section>
    </>
  );
}
