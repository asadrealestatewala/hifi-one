import { describe, expect, it } from "vitest";
import { NAV, visibleNav } from "./nav";
import { SCREEN_GROUPS, SETTINGS_SECTIONS, groupTabs, settingsSections } from "./screen-groups";

const perms = (...keys: string[]) => new Set(keys);

describe("screen groups", () => {
  it("every group a menu entry names exists, and its fallback href is one of its tabs", () => {
    for (const g of NAV) {
      for (const i of g.items) {
        if (!i.group) continue;
        const group = SCREEN_GROUPS.find((x) => x.id === i.group);
        expect(group, `${i.label} names a group that does not exist`).toBeTruthy();
        // a group with a hub (Settings) sends the menu entry to that landing screen instead of a tab
        expect(group!.hub ? [group!.hub] : group!.tabs.map((t) => t.href)).toContain(i.href);
      }
    }
  });

  it("no screen appears twice, in two groups or as a group and a plain entry", () => {
    const hrefs = [...SCREEN_GROUPS.flatMap((g) => g.tabs.map((t) => t.href)), ...NAV.flatMap((g) => g.items.filter((i) => !i.group).map((i) => i.href))];
    expect(new Set(hrefs).size).toBe(hrefs.length);
  });

  it("shows only the tabs a person may open", () => {
    expect(groupTabs("hr-activity", perms("attendance.view_all")).map((t) => t.label)).toEqual(["Attendance", "Attendance report", "End of day", "Scorecards", "Site visits"]);
    expect(groupTabs("hr-activity", perms("monitoring.view_team")).map((t) => t.label)).toEqual(["Time tracking"]);
  });
});

describe("visibleNav", () => {
  it("shows one entry for a group and points it at the first tab the person may open", () => {
    const people = visibleNav(perms("monitoring.view_team")).find((g) => g.id === "people");
    expect(people!.items).toEqual([{ href: "/me/profile", label: "My profile" }, { href: "/hr/monitoring", label: "Staff activity" }]);
  });

  it("drops the entry when the person may open no tab in it", () => {
    const people = visibleNav(perms("hr.view")).find((g) => g.id === "people");
    expect(people!.items.map((i) => i.label)).toEqual(["My profile", "Staff directory", "Hiring"]);
  });

  it("someone with no HR rights sees only their own records under People", () => {
    expect(visibleNav(perms()).find((g) => g.id === "people")!.items).toEqual([{ href: "/me/profile", label: "My profile" }]);
  });

  it("drops the whole group when nothing in it is allowed", () => {
    expect(visibleNav(perms()).find((g) => g.id === "finance")).toBeUndefined();
  });

  it("still filters plain entries by their own permission", () => {
    const people = visibleNav(perms("payroll.view"))!.find((g) => g.id === "people");
    expect(people!.items).toEqual([{ href: "/me/profile", label: "My profile" }, { href: "/payroll", label: "Payroll" }]);
  });

  it("People is a person's own five records, then at most five HR entries", () => {
    const keys = [...NAV.flatMap((g) => g.items.map((i) => i.permission)), ...SCREEN_GROUPS.flatMap((g) => g.tabs.map((t) => t.permission))];
    const all = new Set<string>(keys.filter((p) => p !== null));
    const people = visibleNav(all).find((g) => g.id === "people");
    expect(people!.items.map((i) => i.label)).toEqual(["My attendance", "My leave", "My payslips", "My team", "My profile", "Staff directory", "Staff activity", "Requests & notices", "Hiring", "Payroll"]);
  });
});

describe("Administration", () => {
  it("is three entries, and Settings opens the Settings page rather than the first setup screen", () => {
    const all = new Set<string>([...NAV.flatMap((g) => g.items.map((i) => i.permission)), ...SCREEN_GROUPS.flatMap((g) => g.tabs.map((t) => t.permission))].filter((p) => p !== null));
    const admin = visibleNav(all).find((g) => g.id === "admin");
    expect(admin!.items).toEqual([
      { href: "/settings", label: "Settings" },
      { href: "/users", label: "Users & roles" },
      { href: "/audit-logs", label: "Audit & security" },
    ]);
  });

  it("shows Settings to somebody who may open only one setup screen", () => {
    const admin = visibleNav(perms("jobs.run")).find((g) => g.id === "admin");
    expect(admin!.items).toEqual([{ href: "/settings", label: "Settings" }]);
  });

  it("every settings screen sits in exactly one section of the Settings page", () => {
    const inSections = SETTINGS_SECTIONS.flatMap((s) => s.hrefs);
    expect(new Set(inSections).size).toBe(inSections.length);
    expect([...inSections].sort()).toEqual(SCREEN_GROUPS.find((g) => g.id === "admin-settings")!.tabs.map((t) => t.href).sort());
  });

  it("the Settings page lists only the sections a person may open", () => {
    expect(settingsSections(perms("jobs.run"))).toEqual([{ title: "Monitoring & jobs", what: "What is tracked, and the work that runs on its own.", icon: "clock", tabs: [{ href: "/settings/jobs", label: "Scheduled jobs", permission: "jobs.run" }] }]);
    expect(settingsSections(perms())).toEqual([]);
  });
});

describe("Sales", () => {
  it("is ten entries, with Field visits on its own and Partner Stack last", () => {
    const all = new Set<string>([...NAV.flatMap((g) => g.items.map((i) => i.permission)), ...SCREEN_GROUPS.flatMap((g) => g.tabs.map((t) => t.permission))].filter((p) => p !== null));
    const crm = visibleNav(all).find((g) => g.id === "crm");
    expect(crm!.items.map((i) => i.label)).toEqual(["Contacts", "Leads", "Opportunities", "Prospector", "Field visits", "Campaigns", "Clout Leader", "Proposals & quotations", "Sales reports", "Partner Stack"]);
  });

  it("a field agent sees Field visits and their own prospects, not the team screens", () => {
    const crm = visibleNav(perms("field.capture", "crm.edit")).find((g) => g.id === "crm");
    expect(crm!.items).toEqual([{ href: "/leads/prospector/mine", label: "Prospector" }, { href: "/field", label: "Field visits" }]);
  });
})

describe("Finance, and Clients", () => {
  const all = new Set<string>([...NAV.flatMap((g) => g.items.map((i) => i.permission)), ...SCREEN_GROUPS.flatMap((g) => g.tabs.map((t) => t.permission))].filter((p) => p !== null));

  it("Finance is nine entries, with Vendors and Orders & bills last", () => {
    const fin = visibleNav(all).find((g) => g.id === "finance");
    expect(fin!.items.map((i) => i.label)).toEqual(["Books", "Expense vouchers", "Bank reconciliation", "Budgets", "Commissions", "Financial reports", "Assets & investments", "Vendors", "Orders & bills"]);
  });

  it("Clients is six entries, Clients first", () => {
    const cl = visibleNav(all).find((g) => g.id === "clients");
    expect(cl!.items.map((i) => i.label)).toEqual(["Clients", "Service catalog", "Retainers", "Contracts", "Support requests", "Billing"]);
  });

  it("Assets & investments shows whichever of the two a person may open", () => {
    expect(visibleNav(perms("investments.view")).find((g) => g.id === "finance")!.items).toEqual([{ href: "/investments", label: "Assets & investments" }]);
  });

  it("Partner Stack is one entry, shown only to people who may manage partners", () => {
    expect(visibleNav(perms("partners.manage")).find((g) => g.id === "crm")!.items).toEqual([{ href: "/partner-stack", label: "Partner Stack" }]);
    expect(visibleNav(perms("partners.settings")).find((g) => g.id === "crm")!.items).toEqual([{ href: "/partner-stack/settings", label: "Partner Stack" }]);
    expect(visibleNav(perms("crm.view_all")).flatMap((g) => g.items).some((i) => i.label === "Partner Stack")).toBe(false);
  });

  it("the whole menu is seven groups and 49 entries for somebody who may see everything (Search left the menu; the top bar has it; My week joined Home in Phase 4)", () => {
    expect(visibleNav(all).map((g) => g.title)).toEqual(["Home", "Work", "Sales", "Clients", "Finance", "People", "Admin"]);
    expect(visibleNav(all).reduce((n, g) => n + g.items.length, 0)).toBe(49);
  });

  it("a delivery staff member (tasks, projects, chat, meetings, own HR records) sees 20 entries or fewer", () => {
    const staff = perms("projects.view", "tasks.edit", "chat.use", "meetings.use", "content.view", "self.attendance", "self.leave", "self.payslip", "self.expense");
    const n = visibleNav(staff).reduce((k, g) => k + g.items.length, 0);
    expect(n).toBeLessThanOrEqual(20);
  });
});
