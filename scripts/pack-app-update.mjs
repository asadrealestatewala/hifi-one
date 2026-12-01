// Makes an automatic-update package for the mobile app: the screens (JavaScript bundle and images) without a new APK.
// Run from the repository root:   node scripts/pack-app-update.mjs
// Then upload mobile/dist-update/hifi-one-update-<version>.zip in Settings -> Mobile app -> Automatic updates.
// Raise "version" in mobile/app.json first so people can see which screens they have. Do NOT change "runtimeVersion" unless the
// native part changed (a new library with native code, a new permission): that needs a new APK, and old phones will not get it.
import { execFileSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { zipSync } from "fflate";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const mobile = path.join(root, "mobile");
const out = path.join(mobile, "dist-update");
const build = path.join(out, "export");
const { expo } = JSON.parse(fs.readFileSync(path.join(mobile, "app.json"), "utf8"));
if (!expo.runtimeVersion || typeof expo.runtimeVersion !== "string") throw new Error("mobile/app.json needs a fixed runtimeVersion (for example \"1\").");

fs.rmSync(build, { recursive: true, force: true });
execFileSync("npx", ["expo", "export", "--platform", "android", "--output-dir", build], { cwd: mobile, stdio: "inherit", env: { ...process.env, CI: "1" } });

// the parts of the app config the screens read at run time (name, version, scheme); no secrets live in app.json
const expoConfig = { name: expo.name, slug: expo.slug, scheme: expo.scheme, version: expo.version, runtimeVersion: expo.runtimeVersion };
const files = { "app-update.json": new TextEncoder().encode(JSON.stringify({ runtimeVersion: expo.runtimeVersion, appVersion: expo.version, expoConfig })) };
const walk = (dir) => {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const full = path.join(dir, e.name);
    if (e.isDirectory()) walk(full);
    else files[path.relative(build, full).split(path.sep).join("/")] = new Uint8Array(fs.readFileSync(full));
  }
};
walk(build);
if (!files["metadata.json"]) throw new Error("expo export did not write metadata.json.");
const zip = zipSync(files, { level: 9 });
const file = path.join(out, `hifi-one-update-${expo.version}.zip`);
fs.writeFileSync(file, zip);
console.log(`\nPackage: ${path.relative(root, file)} (${(zip.byteLength / 1048576).toFixed(1)} MB) for runtime ${expo.runtimeVersion}, version ${expo.version}.`);
