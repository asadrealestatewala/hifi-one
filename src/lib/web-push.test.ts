import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { deviceLabel, inboxFor, isPushService, parseSubscription, safeLink, vapidKeys } from "./web-push";

const good = { endpoint: "https://web.push.apple.com/QGk2abc", keys: { p256dh: "BNcRdreALRFXTkOOUHK1EtK2wtaz5Ry4YfYCA_0QTpQtUbVlUls0VJXg7A8u-Ts1XbjhazAkj7I99e8QcYP7DkM", auth: "tBHItJI5svbpez7KI4CCXg" } };

describe("web push", () => {
  it("accepts a real browser subscription from Apple, Google, Mozilla and Microsoft push services", () => {
    expect(parseSubscription(good)).toEqual(good);
    for (const h of ["web.push.apple.com", "fcm.googleapis.com", "updates.push.services.mozilla.com", "wns2-par02p.notify.windows.com"]) expect(isPushService(h)).toBe(true);
  });

  it("refuses addresses that are not a push service, not HTTPS, or carry bad keys (the server would POST there)", () => {
    expect(parseSubscription({ ...good, endpoint: "https://localhost/push" })).toBeNull();
    expect(parseSubscription({ ...good, endpoint: "http://web.push.apple.com/x" })).toBeNull();
    expect(parseSubscription({ ...good, endpoint: "https://web.push.apple.com.evil.test/x" })).toBeNull();
    expect(parseSubscription({ ...good, keys: { p256dh: "not base64!", auth: "x" } })).toBeNull();
    expect(parseSubscription(null)).toBeNull();
    expect(parseSubscription({ endpoint: good.endpoint })).toBeNull();
  });

  it("opens only same-site links in the person's own area from an alert", () => {
    expect(safeLink("/projects/1", "EMPLOYEE")).toBe("/projects/1");
    expect(safeLink("https://evil.test", "EMPLOYEE")).toBe("/notifications");
    expect(safeLink("//evil.test", "EMPLOYEE")).toBe("/notifications");
    expect(safeLink(null, "EMPLOYEE")).toBe("/notifications");
    expect(safeLink("/portal/projects/1", "CLIENT")).toBe("/portal/projects/1");
    // a Client's alert never opens a staff screen
    expect(safeLink("/projects/1", "CLIENT")).toBe("/portal/notifications");
    expect(safeLink("/finance", "VENDOR")).toBe("/vendor/notifications");
    expect(inboxFor("CLIENT")).toBe("/portal/notifications");
  });

  it("labels the device without keeping the user agent", () => {
    expect(deviceLabel("Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X)")).toBe("iPhone");
    expect(deviceLabel("Mozilla/5.0 (Linux; Android 14)")).toBe("Android");
    expect(deviceLabel("Mozilla/5.0 (Windows NT 10.0)")).toBe("Windows");
  });

  it("makes the key pair once and keeps it private on the server", () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "vapid-"));
    const a = vapidKeys(dir);
    expect(a.publicKey).toMatch(/^[A-Za-z0-9_-]{80,}$/);
    const file = path.join(dir, "vapid.json");
    expect(fs.statSync(file).mode & 0o077).toBe(0);
    expect(JSON.parse(fs.readFileSync(file, "utf8")).publicKey).toBe(a.publicKey);
  });
});
