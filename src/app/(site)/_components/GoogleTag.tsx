import { googleTagId } from "@/lib/google-tag";
import { CookieConsent } from "./CookieConsent";

// The Google tag from Analytics (Admin, Data streams, "Install manually"), once per page of the public website. It lives in the
// website layout only, so the ERP and the portals never load it; links from the website into them are plain links (full page load),
// so the tag does not carry over. Page changes inside the website are counted by Analytics' own history tracking.
// UK and European visitors are asked first (CookieConsent, src/lib/site-consent.ts); the banner shows even when no tag is configured,
// so a visitor can still record a choice.
export function GoogleTag() {
  return <CookieConsent tagId={googleTagId()} />;
}
