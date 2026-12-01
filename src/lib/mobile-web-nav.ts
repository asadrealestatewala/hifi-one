// The phone tab bar of the website (and of the iPhone home-screen app): the same tabs and team sections as the Android app,
// each opening the website screen that already serves it. Pure, so tested directly. It only decides what is offered; every
// page still checks its own permission on the server.
import { SECTION_LABEL, isApprover, staffSections, type StaffSection } from "./mobile-kind";

type Perms = { has(p: string): boolean };
export type WebTab = { key: string; href: string; label: string; icon: string; match: string[] };
export type WebSection = { key: StaffSection; href: string; label: string; icon: string };

const SECTION_ICON: Record<StaffSection, string> = {
  owner: "chart", sales: "target", field: "pin", projects: "briefcase", content: "calendar", finance: "receipt", hr: "users", team: "users", partners: "link",
};

// The website screen that opens for a section. Where a section serves two permissions, the screen follows the one the person has.
export function sectionHref(s: StaffSection, p: Perms): string {
  switch (s) {
    case "owner": return "/dashboard";
    case "sales": return "/leads";
    case "field": return p.has("field.capture") ? "/field" : "/leads/prospector/field-team";
    case "projects": return p.has("projects.view") ? "/projects" : "/support";
    case "content": return "/content";
    case "finance": return "/finance/invoices";
    case "hr": return p.has("attendance.view_all") ? "/hr/attendance" : p.has("hr.view") ? "/hr/employees" : "/hr/circulars";
    case "team": return "/me/team";
    case "partners": return "/partner-stack";
  }
}

export function webSections(p: Perms): WebSection[] {
  return staffSections(p).map((key) => ({ key, href: sectionHref(key, p), label: key === "owner" ? "Company overview" : SECTION_LABEL[key], icon: SECTION_ICON[key] }));
}

// Home, Tasks, Work (only with at least one section), Approvals (only for approvers) and Me, as in the Android app.
export function staffTabs(p: Perms): WebTab[] {
  const sections = webSections(p);
  const home = p.has("dashboard.view") ? "/dashboard" : "/me";
  const tabs: WebTab[] = [{ key: "home", href: home, label: "Home", icon: "home", match: [home] }];
  tabs.push({ key: "tasks", href: "/me/tasks", label: "Tasks", icon: "rows", match: ["/me/tasks"] });
  if (sections.length === 1) tabs.push({ key: "work", href: sections[0].href, label: sections[0].label, icon: sections[0].icon, match: [sections[0].href] });
  else if (sections.length > 1) tabs.push({ key: "work", href: "#work", label: "Work", icon: "layers", match: sections.map((s) => s.href) });
  if (isApprover(p)) tabs.push({ key: "approvals", href: "/approvals", label: "Approvals", icon: "check", match: ["/approvals"] });
  tabs.push({ key: "me", href: "/me", label: "Me", icon: "user", match: ["/me", "/account"] });
  return tabs;
}

// Clients: the same five tabs as the client area of the Android app, opening the client portal's screens.
export const CLIENT_TABS: WebTab[] = [
  { key: "home", href: "/portal", label: "Home", icon: "home", match: ["/portal"] },
  { key: "projects", href: "/portal/projects", label: "Projects", icon: "briefcase", match: ["/portal/projects"] },
  { key: "approvals", href: "/portal/approvals", label: "Approvals", icon: "check", match: ["/portal/approvals", "/portal/content"] },
  { key: "requests", href: "/portal/support", label: "Requests", icon: "chat", match: ["/portal/support"] },
  { key: "inbox", href: "/portal/notifications", label: "Inbox", icon: "bell", match: ["/portal/notifications"] },
];

// The tab a path belongs to: the longest matching prefix wins, so /me/tasks is Tasks, not Me. Home pages match only exactly.
export function activeTab(tabs: WebTab[], path: string): string | null {
  let best: { key: string; len: number } | null = null;
  for (const t of tabs) for (const m of t.match) {
    const exact = m === "/portal" || m === "/dashboard";
    const hit = exact ? path === m : path === m || path.startsWith(m + "/");
    if (hit && (!best || m.length > best.len)) best = { key: t.key, len: m.length };
  }
  return best?.key ?? null;
}
