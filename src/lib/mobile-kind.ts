// Who may use which part of the mobile app. Staff get the staff screens; clients (with their own client record) get the
// client area; partners and vendors (with their own vendor record) get their portal, opened inside the app as website pages.
export type MobileKind = "staff" | "client" | "partner" | "vendor";
export const mobileKind = (u: { userType: string; clientId?: string | null; vendorId?: string | null }): MobileKind | null =>
  u.userType === "EMPLOYEE" ? "staff" : u.userType === "CLIENT" && u.clientId ? "client" : u.userType === "PARTNER" ? "partner" : u.userType === "VENDOR" && u.vendorId ? "vendor" : null;
export const NOT_FOR_APP = "This app is for the Hifi team, our Clients, partners and vendors. Your account opens on the website.";

// Which team sections a staff member gets in the app, from the same permissions the website uses. Pure, so tested directly.
// The server still checks the named permission on every request; this only decides what the app offers.
export type StaffSection = "owner" | "sales" | "field" | "projects" | "content" | "finance" | "hr" | "team" | "partners";
export const SECTION_LABEL: Record<StaffSection, string> = { owner: "Company", sales: "Sales", field: "Field", projects: "Projects", content: "Content", finance: "Finance", hr: "HR", team: "My team", partners: "Partners" };
type Perms = { has(p: string): boolean };
// Kinds of approval an approver can decide on the phone, each with the permission the website's own action requires.
export const PHONE_DECISION_PERMISSION: Record<string, string> = {
  leave: "leave.approve", visits: "leave.approve", requests: "hr.manage", onboarding: "onboarding.approve", corrections: "monitoring.view_team",
  // the project manager (or projects.manage) decides; the service checks that
  clientRequests: "projects.view",
};
export function staffSections(p: Perms): StaffSection[] {
  const out: StaffSection[] = [];
  if (p.has("dashboard.executive")) out.push("owner");
  if (p.has("crm.view")) out.push("sales");
  if (p.has("field.capture") || p.has("field.review")) out.push("field");
  // Projects also holds client support, so the support team gets it without project access
  if (p.has("projects.view") || p.has("support.view")) out.push("projects");
  if (p.has("content.view")) out.push("content");
  if (p.has("finance.view")) out.push("finance");
  if (p.has("hr.view") || p.has("attendance.view_all") || p.has("circulars.send")) out.push("hr");
  // HR already sees everyone on its own board, so "My team" is for managers who decide only for their own reports
  if (p.has("leave.approve") && !p.has("attendance.view_all")) out.push("team");
  if (p.has("partners.manage")) out.push("partners");
  return out;
}
// Anyone who can decide at least one kind of thing that the Approvals page gathers gets the Approvals tab. Project managers of a
// project can get client requests without a permission, so the server answers that list for every staff member anyway.
export const APPROVER_PERMISSIONS = ["leave.approve", "attendance.view_all", "hr.manage", "expenses.review", "expenses.approve", "commissions.approve", "commissions.manage", "crm.convert", "onboarding.approve", "monitoring.view_team", "projects.manage"];
export const isApprover = (p: Perms) => APPROVER_PERMISSIONS.some((k) => p.has(k));
