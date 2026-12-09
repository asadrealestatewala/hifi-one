import { describe, expect, it } from "vitest";
import { appMenu } from "./app-menu";
import { claimOnce, computerOnly, isInAppRequest, safeNextPath } from "./app-web";

const perms = (...p: string[]) => new Set(p);

describe("pages that never open inside the app", () => {
  it("covers payroll, books, payments, staff records, monitoring, bank and ID details", () => {
    for (const p of ["/payroll", "/payroll/abc", "/finance/payments/1", "/finance/ledger", "/finance/journals", "/hr/monitoring/screenshots", "/settings/monitoring",
      "/settings/bank-accounts", "/hr/documents", "/hr/employees/abc", "/me/profile", "/partner/details", "/payroll?x=1", "/payroll/"]) {
      expect(computerOnly(p), p).not.toBeNull();
    }
  });
  it("leaves everything else open, including the staff directory list and look-alike paths", () => {
    for (const p of ["/", "/dashboard", "/hr/employees", "/hr/employees?q=a", "/payrolls", "/finance/invoices", "/me", "/me/tasks", "/partner", "/vendor/ledger", "/finance/paymentsx"]) {
      expect(computerOnly(p), p).toBeNull();
    }
  });
});

describe("the in-app browser", () => {
  it("is recognised by the app's mark in the user agent only", () => {
    expect(isInAppRequest("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile HifiOneApp/0.8.0")).toBe(true);
    expect(isInAppRequest("Mozilla/5.0 (Linux; Android 14) Chrome/120 Mobile")).toBe(false);
    expect(isInAppRequest(null)).toBe(false);
  });
  it("is only ever sent to a path on this site", () => {
    expect(safeNextPath("/projects/1?tab=tasks")).toBe("/projects/1?tab=tasks");
    for (const bad of ["https://evil.example", "//evil.example", "/\\evil.example", "javascript:alert(1)", "projects", "/a\r\nSet-Cookie: x", "", null, "/" + "a".repeat(600)]) {
      expect(safeNextPath(bad as string)).toBe("/");
    }
  });
  it("redeems each sign-in code once, and never after it expires", () => {
    const now = 1_000_000;
    expect(claimOnce("code-a", now + 60_000, now)).toBe(true);
    expect(claimOnce("code-a", now + 60_000, now + 1)).toBe(false);
    expect(claimOnce("code-b", now - 1, now)).toBe(false);
  });
});

describe("the app's Menu", () => {
  it("gives staff the website menu their permissions allow, marking computer-only screens", () => {
    const m = appMenu("staff", perms("dashboard.view", "payroll.view", "projects.view"));
    expect(m.home).toBe("/dashboard");
    const all = m.groups.flatMap((g) => g.items);
    expect(all.find((i) => i.path === "/projects")).toEqual({ label: "Projects", path: "/projects" });
    expect(all.find((i) => i.path === "/payroll")?.computerOnly).toBe("Payroll");
    expect(all.some((i) => i.path === "/finance/reports")).toBe(false);
  });
  it("sends staff without the dashboard to My day, and never offers screens a role lacks", () => {
    const m = appMenu("staff", perms());
    expect(m.home).toBe("/me");
    expect(m.groups.flatMap((g) => g.items).some((i) => i.path === "/payroll" || i.path === "/clients")).toBe(false);
  });
  it("gives Clients their portal, with influencer posts and agreements only when they have them", () => {
    const plain = appMenu("client", perms()).groups.flatMap((g) => g.items).map((i) => i.path);
    expect(plain).toContain("/portal/projects");
    expect(plain).not.toContain("/portal/clout");
    expect(plain).not.toContain("/portal/agreements");
    const full = appMenu("client", perms(), { cloutPosts: true, agreements: true }).groups.flatMap((g) => g.items).map((i) => i.path);
    expect(full).toEqual(expect.arrayContaining(["/portal/clout", "/portal/agreements"]));
  });
  it("gives partners their portal, with schools and invoices only under resale or billing terms, and ID details computer-only", () => {
    const basic = appMenu("partner", perms()).groups.flatMap((g) => g.items);
    expect(basic.map((i) => i.path)).not.toContain("/partner/schools");
    expect(basic.map((i) => i.path)).not.toContain("/partner/invoices");
    expect(basic.find((i) => i.path === "/partner/details")?.computerOnly).toBeTruthy();
    const resale = appMenu("partner", perms(), { resale: true }).groups.flatMap((g) => g.items).map((i) => i.path);
    expect(resale).toEqual(expect.arrayContaining(["/partner/schools", "/partner/invoices"]));
    expect(appMenu("partner", perms(), { billing: true }).groups.flatMap((g) => g.items).map((i) => i.path)).toContain("/partner/invoices");
  });
  it("gives vendors their portal", () => {
    const m = appMenu("vendor", perms());
    expect(m.home).toBe("/vendor");
    expect(m.groups[0].items.map((i) => i.path)).toEqual(["/vendor", "/vendor/work", "/vendor/ledger", "/vendor/documents", "/vendor/profile", "/vendor/notifications"]);
  });
});
