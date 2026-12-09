import Script from "next/script";
import { googleTagId, googleTagSrc } from "@/lib/google-tag";

// The Google tag from Analytics (Admin, Data streams, "Install manually"), once per page of the public website. It lives in the
// website layout only, so the ERP and the portals never load it; links from the website into them are plain links (full page load),
// so the tag does not carry over. Page changes inside the website are counted by Analytics' own history tracking.
export function GoogleTag() {
  const id = googleTagId();
  if (!id) return null;
  return (
    <>
      <Script id="google-tag-init" strategy="afterInteractive">
        {"window.dataLayer=window.dataLayer||[];function gtag(){dataLayer.push(arguments);}gtag('js',new Date());"}
      </Script>
      <Script id="google-tag" src={googleTagSrc(id)} strategy="afterInteractive" />
    </>
  );
}
