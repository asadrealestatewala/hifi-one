import type { Metadata } from "next";
import Link from "next/link";
import { PageHero } from "../../_components/Blocks";
import { COMPANY, PHONE, PHONE_HREF } from "../../_content/site";

export const metadata: Metadata = {
  title: "Data deletion",
  description: `How to delete your Hifi One account, or remove a Facebook Page or Instagram account connected to ${COMPANY}, and have its data deleted.`,
  alternates: { canonical: "/site/data-deletion" },
};

export default function DataDeletionPage() {
  return (
    <>
      <PageHero eyebrow="Legal" title="Deleting your data" intro="How to delete your Hifi One account and app data, or disconnect a Facebook Page or Instagram account from our publishing service." />
      <section className="hs-section">
        <div className="hs-container hs-prose" style={{ maxWidth: 760 }}>
          <h2>Delete your Hifi One account</h2>
          <p>Hifi One accounts (staff, clients, partners and vendors, on the website and in the app) are created by {COMPANY}. To have yours deleted:</p>
          <ol>
            <li>Send a request through the <Link href="/site/contact">contact page</Link> or call <a href={PHONE_HREF}>{PHONE}</a>, from the email address or phone number on your account.</li>
            <li>We confirm it is you, close the account at once so nobody can sign in with it, and sign out every phone and browser.</li>
            <li>Within 30 days we delete your sign-in details, phone alert codes and the personal details on your profile, and confirm to you when it is done.</li>
          </ol>
          <p>Records the law or our contracts require us to keep, such as invoices, payments, payroll and tax records, are kept for the period required and then deleted. Work you did for a client (tasks, files, messages) stays with that client&rsquo;s project, without your personal profile details.</p>
          <p>Uninstalling the app or signing out removes everything the app kept on your phone.</p>

          <h2>Remove our access on Facebook</h2>
          <ol>
            <li>On Facebook, open Settings &amp; privacy → Settings.</li>
            <li>Open Business integrations (under Permissions).</li>
            <li>Find our app, tick it and press Remove.</li>
          </ol>
          <p>From that moment we can no longer publish to your Page or Instagram account.</p>

          <h2>Ask us to delete what we stored</h2>
          <p>Send us a request through the <Link href="/site/contact">contact page</Link> or call <a href={PHONE_HREF}>{PHONE}</a>, naming the Page or Instagram account. Within 30 days we disconnect it, delete its access token and account details, and confirm to you when it is done. Your own account manager can also disconnect it for you straight away.</p>

          <h2>What is deleted</h2>
          <p>The Page and Instagram account names, IDs, usernames and access tokens we received from Meta. Posts already published on Facebook or Instagram stay there; you can remove them on Facebook or Instagram yourself.</p>
          <p>See our <Link href="/site/privacy">privacy policy</Link> for more.</p>
        </div>
      </section>
    </>
  );
}
