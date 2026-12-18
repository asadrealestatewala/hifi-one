import type { Metadata } from "next";
import Image from "next/image";
import QRCode from "qrcode";
import { currentReleaseFile, sizeMb } from "@/lib/app-releases";
import { db } from "@/lib/db";
import { resolveApkSource } from "@/lib/mobile-app";
import { websiteOrganizationId } from "@/lib/site-forms";
import { PageHero } from "../../_components/Blocks";
import { Icon } from "../../_components/Icon";
import { CLIENT_AREA_VERSION, CLIENT_FEATURES, atLeast, INSTALL_STEPS, IPHONE_NOTES, IPHONE_STEPS, TEAM_FEATURES } from "../../_content/app";
import IosFirst from "../../_components/IosFirst";
import { SITE_URL } from "../../_content/site";

export const dynamic = "force-dynamic";

export const metadata: Metadata = {
  title: "Get the Hifi One app",
  description: "Hifi One on your phone: download the Android app, or add Hifi One to your iPhone Home Screen. Work, projects, invoices and approvals in your pocket, for the Hifi team and its Clients.",
  alternates: { canonical: "/site/app" },
};

const DOWNLOAD = "/api/app/android";
// The same app is published on Google Play (package co.hifimarketing.hifione); Play keeps it updated on its own, so it is the
// first choice. The direct download stays for phones without Google Play.
const PLAY_URL = "https://play.google.com/store/apps/details?id=co.hifimarketing.hifione";
const dateLabel = (d: Date) => d.toLocaleDateString("en-GB", { day: "numeric", month: "long", year: "numeric", timeZone: "Asia/Karachi" });

// Read-only: shows the version made current in Settings -> Mobile app (or says the app is not published). Never writes.
export default async function AppPage() {
  const orgId = await websiteOrganizationId(db);
  const found = orgId ? await currentReleaseFile(db, orgId) : null;
  const release = found?.release ?? null;
  const legacy = release ? null : resolveApkSource();
  const available = Boolean(release || legacy);
  const qr = available ? await QRCode.toDataURL(`${SITE_URL}${DOWNLOAD}`, { width: 180, margin: 1 }) : null;
  const clientAreaReady = Boolean(release && atLeast(release.version, CLIENT_AREA_VERSION));
  const notes = release?.notes.split("\n").map((l) => l.replace(/^[-*•]\s*/, "").trim()).filter(Boolean) ?? [];

  const appLd = {
    "@context": "https://schema.org",
    "@type": "MobileApplication",
    name: "Hifi One",
    operatingSystem: "Android 7.0 or later",
    applicationCategory: "BusinessApplication",
    description: "Work, projects, invoices and approvals for the Hifi team and its Clients.",
    installUrl: PLAY_URL,
    downloadUrl: PLAY_URL,
    ...(release ? { softwareVersion: release.version } : {}),
    offers: { "@type": "Offer", price: "0", priceCurrency: "USD" },
    publisher: { "@type": "Organization", name: "Hifi Marketing and Technologies", url: SITE_URL },
  };

  return (
    <>
      <script type="application/ld+json" dangerouslySetInnerHTML={{ __html: JSON.stringify(appLd) }} />
      <PageHero eyebrow="Mobile app" title="Hifi One for Android and iPhone" intro="Your work with Hifi, on your phone. One app for the Hifi team and for our Clients: sign in with the account you already use on the website." />
      <IosFirst />

      <section className="hs-section hs-section-tight">
        <div className="hs-container" style={{ maxWidth: 960 }}>
          <div className="hs-app-platforms">
          <div className="hs-card" style={{ display: "flex", flexWrap: "wrap", gap: 32, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 320px", minWidth: 0 }}>
              {available ? (
                <>
                  <h2 style={{ fontSize: 26, margin: "0 0 8px" }}>Get the app</h2>
                  <p style={{ margin: "12px 0 16px" }}>
                    <a href={PLAY_URL} rel="noopener" aria-label="Get Hifi One on Google Play">
                      <Image src="/site/images/google-play-badge.png" alt="" width={188} height={56} />
                    </a>
                  </p>
                  <p style={{ fontSize: 14, opacity: 0.85 }}>No Google Play on your phone? Download the app file directly:</p>
                  {release ? (
                    <p>Version {release.version} · {sizeMb(release.size)} MB · released {dateLabel(release.publishedAt ?? release.createdAt)} · Android 7 or newer</p>
                  ) : (
                    <p>Android 7 or newer{legacy?.sizeMb ? ` · ${legacy.sizeMb} MB` : ""}</p>
                  )}
                  <p style={{ marginTop: 20 }}>
                    <a className="hs-btn" href={DOWNLOAD} download><Icon name="download" size={18} /> Download the app file</a>
                  </p>
                  <p className="hs-app-qr-hint" style={{ marginTop: 14, fontSize: 14, opacity: 0.8 }}>On a computer? Scan the code with your phone&apos;s camera to download the file there.</p>
                </>
              ) : (
                <>
                  <h2 style={{ fontSize: 26, margin: "0 0 8px" }}>Get the app</h2>
                  <p style={{ margin: "12px 0 16px" }}>
                    <a href={PLAY_URL} rel="noopener" aria-label="Get Hifi One on Google Play">
                      <Image src="/site/images/google-play-badge.png" alt="" width={188} height={56} />
                    </a>
                  </p>
                  <p style={{ fontSize: 14, opacity: 0.85 }}>No Google Play on your phone? Sign in on the website from your phone&apos;s browser: <a href="/login">team sign-in</a> or <a href="/portal">client portal</a>.</p>
                </>
              )}
            </div>
            {qr && (
              // eslint-disable-next-line @next/next/no-img-element -- a generated data URL, nothing for next/image to optimise
              <img src={qr} width={180} height={180} alt="QR code that downloads the Hifi One app" className="hs-app-qr" />
            )}
          </div>

          <div id="iphone" className="hs-card hs-app-iphone">
            <h2 style={{ fontSize: 26, margin: "0 0 8px" }}>On iPhone: add Hifi One to your Home Screen</h2>
            <p>No download needed. Hifi One opens full screen with its own icon, like any other app, and sends alerts on iOS 16.4 or newer.</p>
            <ol style={{ margin: "16px 0 0", paddingLeft: 20, display: "grid", gap: 8 }}>{IPHONE_STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
            <p style={{ marginTop: 20 }}>
              <a className="hs-btn" href="/login"><Icon name="arrow" size={18} /> Open Hifi One in Safari</a>
            </p>
            <ul style={{ margin: "20px 0 0", paddingLeft: 20, display: "grid", gap: 8, fontSize: 14, opacity: 0.85 }}>{IPHONE_NOTES.map((n) => <li key={n}>{n}</li>)}</ul>
          </div>
          </div>

          {notes.length > 0 && (
            <div className="hs-card" style={{ marginTop: 24 }}>
              <h2 style={{ fontSize: 20, margin: "0 0 4px" }}>What&apos;s new in {release!.version}</h2>
              <ul className="hs-checks">{notes.map((n) => <li key={n}><Icon name="check" size={16} />{n}</li>)}</ul>
            </div>
          )}

          <div className="hs-grid hs-grid-2" style={{ marginTop: 24 }}>
            <div className="hs-card">
              <h3 className="hs-with-icon"><Icon name="users" size={20} /> For the Hifi team</h3>
              <ul className="hs-checks">{TEAM_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
            </div>
            <div className="hs-card">
              <h3 className="hs-with-icon"><Icon name="building" size={20} /> For clients</h3>
              <ul className="hs-checks">{CLIENT_FEATURES.map((f) => <li key={f}><Icon name="check" size={16} />{f}</li>)}</ul>
              {!clientAreaReady && <p style={{ marginTop: 16, fontSize: 14, opacity: 0.8 }}>The client area arrives in the next version of the Android app. Until then, use the <a href="/portal">client portal</a> in your phone&apos;s browser, or add it to your iPhone Home Screen.</p>}
            </div>
          </div>

          <div className="hs-grid hs-grid-2" style={{ marginTop: 24 }}>
            <div className="hs-card">
              <h3>Installing the app file (without Google Play)</h3>
              <ol style={{ margin: "12px 0 0", paddingLeft: 20, display: "grid", gap: 8 }}>{INSTALL_STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
            <div className="hs-card">
              <h3>Good to know</h3>
              <ul style={{ margin: "12px 0 0", paddingLeft: 20, display: "grid", gap: 8 }}>
                <li>On Google Play the app updates itself. The app file comes straight from Hifi, which is why Android asks before installing it.</li>
                <li>Your sign-in, two-step code and permissions are the same as on the website.</li>
                <li>iPhone: no download. Add Hifi One to your Home Screen from Safari, as shown <a href="#iphone">above</a>.</li>
                {release?.sha256 && <li style={{ wordBreak: "break-all" }}>For IT teams, the file&apos;s SHA-256 checksum: <code>{release.sha256}</code></li>}
              </ul>
            </div>
          </div>
        </div>
      </section>
    </>
  );
}
