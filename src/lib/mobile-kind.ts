// Who may use which part of the mobile app. Staff get the staff screens; clients (with their own client record) get the
// client area. Vendors and partners keep using the web portal.
export type MobileKind = "staff" | "client";
export const mobileKind = (u: { userType: string; clientId?: string | null }): MobileKind | null =>
  u.userType === "EMPLOYEE" ? "staff" : u.userType === "CLIENT" && u.clientId ? "client" : null;
export const NOT_FOR_APP = "This app is for the Hifi team and our clients. Vendors and partners use the web portal.";
