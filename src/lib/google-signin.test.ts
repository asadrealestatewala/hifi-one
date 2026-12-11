import { describe, expect, it } from "vitest";
import { googleLoginUrl, signGoogleState, verifyGoogleState } from "./google-signin";
import { cleanOAuthClient, cleanSignIn } from "./integration-keys";
import { explain } from "./search-import";

const SECRET = "s".repeat(40);

describe("Google sign-in", () => {
  it("accepts only its own, recent state for the same person", () => {
    const now = Date.parse("2026-12-11T08:00:00Z");
    const st = signGoogleState({ userId: "u1", organizationId: "o1" }, SECRET, now);
    expect(verifyGoogleState(st, SECRET, now + 60_000)).toEqual({ userId: "u1", organizationId: "o1" });
    expect(verifyGoogleState(st, SECRET, now + 16 * 60_000)).toBeNull(); // expired
    expect(verifyGoogleState(st, "x".repeat(40), now)).toBeNull(); // another server's secret
    expect(verifyGoogleState(`${st}x`, SECRET, now)).toBeNull(); // tampered
    expect(verifyGoogleState(st, "short", now)).toBeNull();
  });

  it("asks for read-only access that lasts, and comes back to Hifi One", () => {
    const u = new URL(googleLoginUrl("123-abc.apps.googleusercontent.com", "st", { baseUrl: "https://hifimarketing.co" }));
    expect(u.searchParams.get("redirect_uri")).toBe("https://hifimarketing.co/api/integrations/google/callback");
    expect(u.searchParams.get("access_type")).toBe("offline");
    expect(u.searchParams.get("prompt")).toBe("consent");
    const scope = u.searchParams.get("scope")!;
    expect(scope).toContain("webmasters.readonly");
    expect(scope).toContain("analytics.readonly");
    expect(scope).not.toMatch(/auth\/webmasters(\s|$)|auth\/analytics(\s|$)/); // never the write scopes
  });

  it("takes the downloaded client file or plain JSON, and refuses anything else", () => {
    expect(JSON.parse(cleanOAuthClient('{"installed":{"client_id":"9-x.apps.googleusercontent.com","client_secret":"GOCSPX-abcdefgh"}}'))).toEqual({ client_id: "9-x.apps.googleusercontent.com", client_secret: "GOCSPX-abcdefgh" });
    expect(() => cleanOAuthClient("not json")).toThrow(/JSON/);
    expect(() => cleanOAuthClient('{"client_id":"9-x.apps.googleusercontent.com"}')).toThrow(/secret/);
    expect(() => cleanSignIn("1//pasted-token")).toThrow(/Connect with Google/);
  });

  it("explains a dropped sign-in and missing access in words about the connected account", () => {
    expect(explain(400, '{"error":"invalid_grant"}', "Search Console", "signin")).toMatch(/Connect with Google again/);
    expect(explain(403, "{}", "Search Console", "signin")).toMatch(/connected Google account/);
    expect(explain(403, "{}", "Analytics", "signin")).toMatch(/connected Google account/);
    expect(explain(403, "{}", "Analytics")).toMatch(/service account/);
  });
});
