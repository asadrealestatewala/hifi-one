// The Hifi One mobile app download page (/site/app). The app file itself and its version come from Settings -> Mobile app
// (src/lib/app-releases.ts); this file only holds the words.
export const TEAM_FEATURES = [
  "See your tasks and move them along",
  "Clock in, take breaks and clock out",
  "Request leave and check your balances",
  "Get alerts and read your inbox",
] as const;

export const CLIENT_FEATURES = [
  "Follow your projects and their progress",
  "See your invoices and what is due",
  "Approve content and deliverables",
  "Send requests to your account team",
] as const;

// The first app version with the client area. While the website offers an older version, the page tells clients to use the portal.
export const CLIENT_AREA_VERSION = "0.3.0";
export const atLeast = (version: string, min: string) => {
  const a = version.split(".").map(Number), b = min.split(".").map(Number);
  for (let i = 0; i < Math.max(a.length, b.length); i++) if ((a[i] ?? 0) !== (b[i] ?? 0)) return (a[i] ?? 0) > (b[i] ?? 0);
  return true;
};

export const INSTALL_STEPS = [
  "Open this page on your Android phone and tap Download the app.",
  "Open the downloaded file. If Android asks, allow your browser to install apps, for this one time.",
  "Open Hifi One and sign in with the same email or phone and password you use on the website.",
] as const;

// iPhone: Hifi One is added to the Home Screen from Safari (Apple's own way of installing a web app). It then opens full screen
// with its own icon, and on iOS 16.4 or newer it can send alerts.
export const IPHONE_STEPS = [
  "Open hifimarketing.co/login in Safari on your iPhone.",
  "Tap the Share button (the square with an arrow pointing up) at the bottom of the screen.",
  "Scroll down and tap Add to Home Screen, then tap Add.",
  "Open Hifi One from your Home Screen and sign in with the same email or phone and password you use on the website.",
  "Tap Turn on alerts when Hifi One asks, then Allow, to get new tasks, approvals and messages as phone alerts.",
] as const;

export const IPHONE_NOTES = [
  "It is not in the App Store: Apple lets companies add web apps to the Home Screen straight from Safari, so there is nothing to download.",
  "Alerts need iOS 16.4 or newer and only work when Hifi One is opened from the Home Screen icon, not from a Safari tab.",
  "Photos and location work while Hifi One is open. Field agents who log many visits without signal are better served by the Android app.",
  "If Hifi One is not used for several weeks, iPhone may clear what it saved on the phone; just sign in again.",
] as const;
