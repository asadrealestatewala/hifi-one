import type { PermissionKey } from "@/lib/permissions";
import { groupTabs, screenGroup } from "./screen-groups";

// permission null = every signed-in employee (own profile, own tasks, help, own security)
// group = a screen group from screen-groups.ts: one entry standing for several tabbed screens. It shows when the
// person can open at least one tab and points at the first one they can open, so `href` here is only the fallback.
export type NavItem = { href: string; label: string; permission: PermissionKey | null; group?: string };
export type NavGroup = { id: string; title: string; icon: string; items: NavItem[] };

// Menu items render only when the user holds the permission. Pages and actions re-check on the server,
// so hiding a link is never the only protection.
// Seven groups (Friendliness Phase 3, 2026-12-18; was ten): Home, Work, Sales, Clients, Finance, People, Admin. Every address is
// unchanged. Group ids are kept where a group survives (overview, projects, crm, clients, finance, people, admin) so saved menu
// layouts and the sidebar badges still apply; the merged groups (partners, vendors, me) are mapped in menu-layout.ts.
export const NAV: NavGroup[] = [
  // My day and My tasks come first: for most staff this group is the whole day
  { id: "overview", title: "Home", icon: "home", items: [
    { href: "/me", label: "My day", permission: null },
    { href: "/me/tasks", label: "My tasks", permission: null },
    { href: "/me/week", label: "My week", permission: null },
    { href: "/dashboard", label: "Dashboard", permission: "dashboard.view" },
    { href: "/approvals", label: "Approvals", permission: null },
    { href: "/mail", label: "Mailbox", permission: null },
    { href: "/assistant", label: "Assistant", permission: "assistant.use" },
  ] },
  { id: "projects", title: "Work", icon: "briefcase", items: [
    { href: "/projects", label: "Projects", permission: "projects.view" },
    { href: "/content", label: "Content calendar", permission: "content.view" },
    { href: "/chat", label: "Team chat", permission: "chat.use" },
    { href: "/meetings", label: "Meetings", permission: "meetings.use" },
  ] },
  // Leads, Prospector and Sales reports are tab groups (screen-groups.ts); Field visits stays on its own because
  // for a field agent it is the only screen they open, and it works offline. CRM wording is unchanged (in daily use).
  { id: "crm", title: "Sales", icon: "target", items: [
    { href: "/contacts", label: "Contacts", permission: "crm.view" },
    { href: "/leads", label: "Leads", permission: null, group: "crm-leads" },
    { href: "/pipeline", label: "Opportunities", permission: "crm.view" },
    { href: "/leads/prospector", label: "Prospector", permission: null, group: "crm-prospector" },
    { href: "/field", label: "Field visits", permission: "field.capture" },
    { href: "/campaigns", label: "Campaigns", permission: "campaigns.view" },
    { href: "/clout", label: "Clout Leader", permission: "clout.view" },
    { href: "/quotes", label: "Proposals & quotations", permission: "quotes.view" },
    { href: "/sales/activity", label: "Sales reports", permission: null, group: "crm-reports" },
    { href: "/partner-stack", label: "Partner Stack", permission: null, group: "partner-stack" },
  ] },
  { id: "clients", title: "Clients", icon: "layers", items: [
    { href: "/clients", label: "Clients", permission: "clients.view" },
    { href: "/services", label: "Service catalog", permission: "catalog.view" },
    { href: "/engagements", label: "Retainers", permission: "clients.view" },
    { href: "/contracts", label: "Contracts", permission: null, group: "client-contracts" },
    { href: "/support", label: "Support requests", permission: "support.view" },
    { href: "/finance/invoices", label: "Billing", permission: null, group: "client-billing" },
  ] },
  { id: "finance", title: "Finance", icon: "wallet", items: [
    { href: "/finance/ledger", label: "Books", permission: null, group: "fin-books" },
    { href: "/expenses", label: "Expense vouchers", permission: "expenses.view" },
    { href: "/finance/reconciliation", label: "Bank reconciliation", permission: "bank.reconcile" },
    { href: "/finance/budgets", label: "Budgets", permission: "budget.view" },
    { href: "/finance/commissions", label: "Commissions", permission: "commissions.manage" },
    { href: "/finance/reports", label: "Financial reports", permission: "reports.view" },
    { href: "/assets", label: "Assets & investments", permission: null, group: "fin-assets" },
    { href: "/vendors", label: "Vendors", permission: "vendors.view" },
    { href: "/procurement", label: "Orders & bills", permission: "vendors.view" },
  ] },
  // A person's own records first, then the HR screens (each a screen group with tabs) for those who run HR.
  // Everything else a person owns lives on My day (/me), grouped there, so the menu stays short without hiding anything.
  { id: "people", title: "People", icon: "users", items: [
    { href: "/me/attendance", label: "My attendance", permission: "self.attendance" },
    { href: "/me/leave", label: "My leave", permission: "self.leave" },
    { href: "/me/payslips", label: "My payslips", permission: "self.payslip" },
    { href: "/me/team", label: "My team", permission: "leave.approve" },
    { href: "/me/profile", label: "My profile", permission: null },
    { href: "/hr/employees", label: "Staff directory", permission: null, group: "hr-records" },
    { href: "/hr/attendance", label: "Staff activity", permission: null, group: "hr-activity" },
    { href: "/hr/leave", label: "Requests & notices", permission: null, group: "hr-requests" },
    { href: "/hr/applications", label: "Hiring", permission: null, group: "hr-hiring" },
    { href: "/payroll", label: "Payroll", permission: "payroll.view" },
  ] },
  // Three entries: the Settings page (fifteen setup screens, grouped there), and two tab groups.
  { id: "admin", title: "Admin", icon: "settings", items: [
    { href: "/settings", label: "Settings", permission: null, group: "admin-settings" },
    { href: "/users", label: "Users & roles", permission: null, group: "admin-people" },
    { href: "/audit-logs", label: "Audit & security", permission: null, group: "admin-audit" },
  ] },
];

export type QuickCreate = { href: string; label: string; permission: PermissionKey; icon: string };
export const QUICK_CREATE: QuickCreate[] = [
  // Each entry opens the form itself (?new=1 opens the list's side panel), not the list behind it
  { href: "/projects?newtask=1", label: "New task", permission: "projects.manage", icon: "check" },
  { href: "/leads?new=1", label: "New lead", permission: "crm.edit", icon: "target" },
  { href: "/clients?new=1", label: "New client", permission: "clients.edit", icon: "building" },
  { href: "/quotes/new", label: "New proposal or quotation", permission: "quotes.manage", icon: "file" },
  { href: "/finance/invoices/new", label: "New invoice", permission: "finance.post", icon: "receipt" },
  { href: "/projects?new=1", label: "New project", permission: "projects.manage", icon: "briefcase" },
  { href: "/meetings", label: "New meeting", permission: "meetings.use", icon: "video" },
  { href: "/expenses", label: "New expense voucher", permission: "self.expense", icon: "wallet" },
  { href: "/me/leave", label: "Request leave", permission: "self.leave", icon: "calendar" },
];

// The menu a person may see, before their own arrangement is applied. Used by the layout and by the action that saves the arrangement.
export function visibleNav(permissions: ReadonlySet<string>) {
  return NAV.map((g) => ({
    id: g.id, title: g.title, icon: g.icon,
    items: g.items.flatMap((i) => {
      if (i.group) {
        const tabs = groupTabs(i.group, permissions);
        if (tabs.length === 0) return [];
        return [{ href: screenGroup(i.group).hub ?? tabs[0].href, label: i.label }];
      }
      return i.permission === null || permissions.has(i.permission) ? [{ href: i.href, label: i.label }] : [];
    }),
  })).filter((g) => g.items.length > 0);
}
