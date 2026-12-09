// The "Menu" of the Android app: every website screen a person may open, grouped as on the website, built on the server from
// the same permissions and portal rules the website uses. The app opens each entry as a website page inside the app, so a
// module added to the website (and to its menu in nav.ts) appears in the app at once, with no app release.
// Pure, so tested directly. It only decides what is offered; every page still checks its own guard on the server.
import { visibleNav } from "../components/shell/nav";
import { COMPUTER_ONLY, computerOnly } from "./app-web";
import type { MobileKind } from "./mobile-kind";

export type AppMenuItem = { label: string; path: string; computerOnly?: string };
export type AppMenuGroup = { id: string; title: string; items: AppMenuItem[] };
export type AppMenu = { home: string; groups: AppMenuGroup[]; computerOnly: { prefix: string; why: string }[] };

// What a portal shows depends on the person's own records; the route reads these and passes them in.
export type PortalFacts = { cloutPosts?: boolean; agreements?: boolean; resale?: boolean; billing?: boolean };

const item = (label: string, path: string): AppMenuItem => {
  const why = computerOnly(path);
  return why ? { label, path, computerOnly: why } : { label, path };
};

export function appMenu(kind: MobileKind, permissions: ReadonlySet<string>, facts: PortalFacts = {}): AppMenu {
  const base = { computerOnly: COMPUTER_ONLY };
  if (kind === "staff") {
    return {
      ...base,
      home: permissions.has("dashboard.view") ? "/dashboard" : "/me",
      groups: visibleNav(permissions).map((g) => ({ id: g.id, title: g.title, items: g.items.map((i) => item(i.label, i.href)) })),
    };
  }
  if (kind === "client") {
    return {
      ...base,
      home: "/portal",
      groups: [
        { id: "work", title: "Your work", items: [
          item("Overview", "/portal"), item("Projects", "/portal/projects"), item("Approvals", "/portal/approvals"), item("Content", "/portal/content"),
          item("Brand & media", "/portal/brand"),
          ...(facts.cloutPosts ? [item("Influencer posts", "/portal/clout")] : []),
          item("Meetings", "/portal/meetings"), item("Support", "/portal/support"),
        ] },
        { id: "money", title: "Agreements & billing", items: [
          ...(facts.agreements ? [item("Agreements", "/portal/agreements")] : []),
          item("Proposals & quotations", "/portal/quotes"), item("Statement", "/portal/statement"),
        ] },
        { id: "updates", title: "Updates", items: [item("Updates", "/portal/notifications")] },
      ],
    };
  }
  if (kind === "partner") {
    return {
      ...base,
      home: "/partner",
      groups: [{ id: "partner", title: "Hifi Partner Stack", items: [
        item("Overview", "/partner"), item("Academy", "/partner/academy"),
        ...(facts.resale ? [item("My schools", "/partner/schools")] : []),
        ...(facts.resale || facts.billing ? [item("Invoices", "/partner/invoices")] : []),
        item("My details", "/partner/details"),
      ] }],
    };
  }
  return {
    ...base,
    home: "/vendor",
    groups: [{ id: "vendor", title: "Vendor portal", items: [
      item("Opportunities", "/vendor"), item("Work & bills", "/vendor/work"), item("Statement", "/vendor/ledger"),
      item("Documents", "/vendor/documents"), item("Profile", "/vendor/profile"), item("Updates", "/vendor/notifications"),
    ] }],
  };
}
