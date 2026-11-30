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
