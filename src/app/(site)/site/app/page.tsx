import type { Metadata } from "next";
import Link from "next/link";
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

  return (
    <>
      <PageHero eyebrow="Mobile app" title="Hifi One for Android and iPhone" intro="Your work with Hifi, on your phone. One app for the Hifi team and for our Clients: sign in with the account you already use on the website." />
      <IosFirst />

      <section className="hs-section hs-section-tight">
        <div className="hs-container" style={{ maxWidth: 960 }}>
          <div className="hs-app-platforms">
          <div className="hs-card" style={{ display: "flex", flexWrap: "wrap", gap: 32, alignItems: "center", justifyContent: "space-between" }}>
            <div style={{ flex: "1 1 320px", minWidth: 0 }}>
              {available ? (
                <>
                  <h2 style={{ fontSize: 26, margin: "0 0 8px" }}>Download the app</h2>
                  {release ? (
                    <p>Version {release.version} · {sizeMb(release.size)} MB · released {dateLabel(release.publishedAt ?? release.createdAt)} · Android 7 or newer</p>
                  ) : (
                    <p>Android 7 or newer{legacy?.sizeMb ? ` · ${legacy.sizeMb} MB` : ""}</p>
                  )}
                  <p style={{ marginTop: 20 }}>
                    <a className="hs-btn" href={DOWNLOAD} download><Icon name="download" size={18} /> Download the app</a>
                  </p>
                  <p className="hs-app-qr-hint" style={{ marginTop: 14, fontSize: 14, opacity: 0.8 }}>On a computer? Scan the code with your phone&apos;s camera to download it there.</p>
                </>
              ) : (
                <>
                  <h2 style={{ fontSize: 26, margin: "0 0 8px" }}>The app is being prepared</h2>
                  <p>The download will appear here as soon as it is published. Until then, sign in on the website from your phone&apos;s browser: <Link href="/login">team sign-in</Link> or <Link href="/portal">client portal</Link>.</p>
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
              <Link className="hs-btn" href="/login"><Icon name="arrow" size={18} /> Open Hifi One in Safari</Link>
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
              {!clientAreaReady && <p style={{ marginTop: 16, fontSize: 14, opacity: 0.8 }}>The client area arrives in the next version of the Android app. Until then, use the <Link href="/portal">client portal</Link> in your phone&apos;s browser, or add it to your iPhone Home Screen.</p>}
            </div>
          </div>

          <div className="hs-grid hs-grid-2" style={{ marginTop: 24 }}>
            <div className="hs-card">
              <h3>How to install on Android</h3>
              <ol style={{ margin: "12px 0 0", paddingLeft: 20, display: "grid", gap: 8 }}>{INSTALL_STEPS.map((s) => <li key={s}>{s}</li>)}</ol>
            </div>
            <div className="hs-card">
              <h3>Good to know</h3>
              <ul style={{ margin: "12px 0 0", paddingLeft: 20, display: "grid", gap: 8 }}>
                <li>The app comes straight from Hifi, not from the Play Store, which is why Android asks before installing it.</li>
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
