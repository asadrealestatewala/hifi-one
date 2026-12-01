import { describe, expect, it } from "vitest";
import { CLIENT_TABS, activeTab, sectionHref, staffTabs, webSections } from "./mobile-web-nav";

const p = (...k: string[]) => new Set(k);
const keys = (t: { key: string }[]) => t.map((x) => x.key);

describe("phone tab bar of the website", () => {
  it("gives a plain staff member Home, Tasks and Me only (no Work, no Approvals)", () => {
    const tabs = staffTabs(p("dashboard.view"));
    expect(keys(tabs)).toEqual(["home", "tasks", "me"]);
    expect(tabs[0].href).toBe("/dashboard");
  });

  it("sends someone without the dashboard to their own page for Home", () => {
    expect(staffTabs(p())[0].href).toBe("/me");
  });

  it("names the Work tab after the only section a role has and opens its screen", () => {
    const tabs = staffTabs(p("dashboard.view", "crm.view"));
    expect(keys(tabs)).toEqual(["home", "tasks", "work", "me"]);
    expect(tabs[2]).toMatchObject({ label: "Sales", href: "/leads" });
  });

  it("gives several sections a Work sheet, with the same sections as the Android app", () => {
    const perms = p("dashboard.view", "dashboard.executive", "crm.view", "finance.view", "hr.view", "attendance.view_all", "leave.approve", "partners.manage");
    const tabs = staffTabs(perms);
    expect(keys(tabs)).toEqual(["home", "tasks", "work", "approvals", "me"]);
    expect(tabs[2].href).toBe("#work");
    expect(webSections(perms).map((s) => [s.key, s.href])).toEqual([
      ["owner", "/dashboard"], ["sales", "/leads"], ["finance", "/finance/invoices"], ["hr", "/hr/attendance"], ["partners", "/partner-stack"],
    ]);
  });

  it("offers Approvals only to people who can decide something", () => {
    expect(keys(staffTabs(p("leave.approve")))).toContain("approvals");
    expect(keys(staffTabs(p("crm.view", "content.view")))).not.toContain("approvals");
  });

  it("opens the screen the person is allowed to see when a section serves two permissions", () => {
    expect(sectionHref("field", p("field.capture"))).toBe("/field");
    expect(sectionHref("field", p("field.review"))).toBe("/leads/prospector/field-team");
    expect(sectionHref("projects", p("support.view"))).toBe("/support");
    expect(sectionHref("hr", p("hr.view"))).toBe("/hr/employees");
    expect(sectionHref("hr", p("circulars.send"))).toBe("/hr/circulars");
    expect(sectionHref("team", p("leave.approve"))).toBe("/me/team");
  });

  it("gives no section to someone without the permission (denied case)", () => {
    expect(webSections(p("dashboard.view", "tasks.edit"))).toEqual([]);
  });

  it("marks the right tab: the longest match wins and home pages match only exactly", () => {
    const tabs = staffTabs(p("dashboard.view", "crm.view"));
    expect(activeTab(tabs, "/me/tasks")).toBe("tasks");
    expect(activeTab(tabs, "/me/leave")).toBe("me");
    expect(activeTab(tabs, "/leads/abc")).toBe("work");
    expect(activeTab(tabs, "/dashboard")).toBe("home");
    expect(activeTab(tabs, "/finance")).toBeNull();
    expect(activeTab(CLIENT_TABS, "/portal")).toBe("home");
    expect(activeTab(CLIENT_TABS, "/portal/projects/1")).toBe("projects");
    expect(activeTab(CLIENT_TABS, "/portal/content")).toBe("approvals");
    expect(activeTab(CLIENT_TABS, "/portal/statement")).toBeNull();
  });
});
