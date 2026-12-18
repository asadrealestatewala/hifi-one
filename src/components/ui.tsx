// Small building blocks so every screen looks and behaves the same.
import type { ReactNode } from "react";
import Link from "next/link";
import Icon from "@/components/shell/Icon";
import type { IconName } from "@/components/shell/Icon";
import { guess, type Tone } from "@/lib/tint";
import SubmitButton from "./ui/SubmitButton";
import { DrawerCancel } from "./ui/Drawer";
import { rangePresets } from "@/lib/date-range";
import { listHref } from "@/lib/list-params";

// `tabs` is the row of screens this one belongs to (a ScreenTabs element), shown under the title so several
// screens on one subject read as one screen with tabs instead of several menu entries.
export function PageHeader({ title, subtitle, actions, tabs, back }: { title: string; subtitle?: ReactNode; actions?: ReactNode; tabs?: ReactNode; back?: { href: string; label: string } }) {
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div className="min-w-0">
          {back && <Link href={back.href} className="mb-1 inline-flex items-center gap-1 text-sm text-muted transition hover:text-foreground">← {back.label}</Link>}
          <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
          {subtitle && <p className="mt-1 max-w-2xl text-sm text-muted">{subtitle}</p>}
        </div>
        {actions && <div className="flex flex-wrap items-center gap-2">{actions}</div>}
      </div>
      {tabs}
    </div>
  );
}

const TONES = {
  neutral: "bg-hover text-muted",
  primary: "bg-primary/10 text-primary",
  success: "bg-success/10 text-success",
  warning: "bg-warning/10 text-warning",
  danger: "bg-brand/10 text-brand",
  info: "bg-info/10 text-info",
  discovery: "bg-discovery/10 text-discovery",
} as const;
export function Badge({ children, tone = "neutral" }: { children: ReactNode; tone?: keyof typeof TONES }) {
  return <span className={`inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ${TONES[tone]}`}>{children}</span>;
}

export function Progress({ value, max, label }: { value: number; max: number | null; label?: string }) {
  if (!max) return <span className="text-xs text-muted">{value}</span>;
  const pct = Math.min(100, Math.round((value / max) * 100));
  return (
    <div className="min-w-24" title={label ?? `${value} of ${max}`}>
      <div className="mb-1 flex justify-between text-xs"><span className="font-medium">{value}</span><span className="text-muted">/ {max}</span></div>
      <div className="h-1.5 overflow-hidden rounded-full bg-hover" role="progressbar" aria-valuenow={value} aria-valuemin={0} aria-valuemax={max}>
        <div className={`h-full rounded-full ${pct >= 100 ? "bg-success" : "bg-primary"}`} style={{ width: `${pct}%` }} />
      </div>
    </div>
  );
}

// A KPI card. With `href` the whole card is a link to the filtered list behind the number (keyboard reachable,
// with a visible arrow so it reads as clickable).
export function Stat({ label, value, hint, href, icon, tone }: { label: string; value: ReactNode; hint?: ReactNode; href?: string; icon?: IconName; tone?: Tone }) {
  const [gi, gt] = guess(label);
  const t = tone ?? gt;
  const body = (
    <div className="flex items-start gap-3">
      <span className="grid h-9 w-9 shrink-0 place-items-center rounded-xl" style={{ background: `color-mix(in srgb, var(--tint-${t}) 14%, transparent)`, color: `var(--tint-${t})` }}>
        <Icon name={icon ?? gi} className="h-[18px] w-[18px]" />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex items-center justify-between text-xs font-medium text-muted">{label}{href && <Icon name="chevron" className="h-3.5 w-3.5 opacity-60 transition group-hover:translate-x-0.5 group-hover:opacity-100" />}</p>
        <p className="mt-0.5 text-2xl font-semibold tracking-tight">{value}</p>
        {hint && <p className="mt-0.5 text-xs text-muted">{hint}</p>}
      </div>
    </div>
  );
  return href
    ? <Link href={href} className="group card block !p-4 transition hover:border-primary/40 hover:shadow-md" aria-label={`${label}: open the list`}>{body}</Link>
    : <div className="card !p-4">{body}</div>;
}

// Shows the filters applied to a report, each removable, and a way back to where the person came from.
export function AppliedFilters({ items, clearHref, backHref, backLabel = "Back to dashboard" }: { items: { label: string; removeHref: string }[]; clearHref: string; backHref?: string; backLabel?: string }) {
  if (items.length === 0 && !backHref) return null;
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" aria-label="Applied filters">
      {backHref && <Link href={backHref} className="btn-ghost !py-1">← {backLabel}</Link>}
      {items.length > 0 && <span className="text-muted">Filtered by</span>}
      {items.map((i) => (
        <Link key={i.label} href={i.removeHref} className="inline-flex items-center gap-1 rounded-full border border-primary/30 bg-primary/10 px-2.5 py-0.5 text-[13px] text-primary hover:bg-primary/15" aria-label={`Remove filter ${i.label}`}>{i.label} <span aria-hidden>×</span></Link>
      ))}
      {items.length > 1 && <Link href={clearHref} className="text-xs text-muted underline">Clear all</Link>}
    </div>
  );
}

// An empty list or panel: what is missing, one line on what to do, and (when the person may do it) the button that does it,
// so nobody has to hunt for the "New" button elsewhere on the page.
export function Empty({ title, children, action }: { title: string; children?: ReactNode; action?: { href: string; label: string } }) {
  return (
    <div className="card flex flex-col items-center gap-1 py-10 text-center">
      <span aria-hidden className="mb-2 grid h-11 w-11 place-items-center rounded-full bg-primary/10 text-primary"><Icon name={action ? "plus" : "check"} className="h-5 w-5" /></span>
      <p className="font-medium">{title}</p>
      {children && <p className="max-w-md text-sm text-muted">{children}</p>}
      {action && <Link href={action.href} className="btn mt-3"><Icon name="plus" className="h-4 w-4" />{action.label}</Link>}
    </div>
  );
}

export function Notice({ kind, children }: { kind: "error" | "ok"; children: ReactNode }) {
  return kind === "error"
    ? <p role="alert" className="rounded-lg bg-brand/10 px-3 py-2 text-sm text-brand">{children}</p>
    : <p className="rounded-lg bg-success/10 px-3 py-2 text-sm text-success">{children}</p>;
}

// ---------- shared list-screen pieces ----------
const STATUS_TONE: Record<string, keyof typeof TONES> = {
  ACTIVE: "success", SIGNED: "success", PAID: "success", APPROVED: "success", ACCEPTED: "success", COMPLETED: "success", POSTED: "success", LIVE: "success", PUBLISHED: "success", CUSTOMER: "success", WON: "success", ISSUED: "primary", SENT: "primary", SCHEDULED: "primary", PARTIALLY_PAID: "warning",
  DRAFT: "neutral", PENDING: "warning", ON_HOLD: "warning", SUBMITTED: "warning", UNDER_REVIEW: "warning", IN_REVIEW: "primary", OVERDUE: "danger", CANCELLED: "danger", REJECTED: "danger", DECLINED: "danger", ENDED: "neutral", TERMINATED: "danger", EXPIRED: "neutral", CREDITED: "neutral", INVOICED: "success", INACTIVE: "warning", ARCHIVED: "neutral", EXITED: "neutral",
};
export const statusTone = (s: string): keyof typeof TONES => STATUS_TONE[s.toUpperCase().replace(/ /g, "_")] ?? "neutral";
export function StatusBadge({ status }: { status: string }) { return <Badge tone={statusTone(status)}>{status.toLowerCase().replace(/_/g, " ")}</Badge>; }

// A row of filter chips with counts, each one a link, so the filter lives in the address and can be shared or bookmarked.
export function Chips({ items, current }: { items: { key: string; label: string; count?: number; href: string }[]; current: string }) {
  return (
    <nav aria-label="Filter" className="flex flex-wrap gap-1.5">
      {items.map((i) => (
        <Link key={i.key} href={i.href} aria-current={current === i.key ? "page" : undefined}
          className={`inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-[13px] font-medium transition ${current === i.key ? "border-primary bg-primary text-white" : "border-border bg-surface text-muted hover:border-primary/40 hover:text-foreground"}`}>
          {i.label}{i.count !== undefined && <span className={`rounded-full px-1.5 text-xs ${current === i.key ? "bg-white/20" : "bg-hover"}`}>{i.count}</span>}
        </Link>
      ))}
    </nav>
  );
}

export function SearchBox({ q, placeholder, hidden }: { q?: string; placeholder: string; hidden?: Record<string, string | undefined> }) {
  return (
    <form role="search" className="relative min-w-60 flex-1 sm:max-w-sm">
      {Object.entries(hidden ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <Icon name="search" className="pointer-events-none absolute left-3 top-1/2 h-4 w-4 -translate-y-1/2 text-muted" />
      <input name="q" defaultValue={q} placeholder={placeholder} aria-label={placeholder} aria-keyshortcuts="/" data-list-search className="input !pl-9 sm:!pr-9" />
      <kbd className="pointer-events-none absolute right-2.5 top-1/2 hidden -translate-y-1/2 rounded border border-border px-1.5 text-[11px] text-muted sm:block" title="Press / to search">/</kbd>
    </form>
  );
}

// The bar above every list: search on the left, then filters, then the list's actions pushed to the right.
// Same order on every list so people find search, filters and the main button in the same place each time.
export function ListToolbar({ search, filters, actions, children }: { search?: ReactNode; filters?: ReactNode; actions?: ReactNode; children?: ReactNode }) {
  return (
    <div className="flex flex-wrap items-center gap-3">
      {search}
      {filters}
      {children}
      {actions && <div className="ml-auto flex flex-wrap items-center gap-2">{actions}</div>}
    </div>
  );
}

export function NewButton({ href, children }: { href: string; children: ReactNode }) {
  return <Link href={href} className="btn"><Icon name="plus" className="h-4 w-4" />{children}</Link>;
}

// Footer for a paged list: "51–100 of 230" with previous and next links. `href(n)` builds the address of page n
// keeping the current filters, so pages can be shared.
export function Pager({ page, size, total, href }: { page: number; size: number; total: number; href: (page: number) => string }) {
  const pages = Math.max(1, Math.ceil(total / size));
  const from = total === 0 ? 0 : Math.min((page - 1) * size + 1, total);
  const to = Math.min(page * size, total);
  const link = "rounded-lg border border-border bg-surface px-3 py-1 text-[13px] font-medium hover:bg-hover";
  const off = "rounded-lg border border-border px-3 py-1 text-[13px] text-muted opacity-50";
  return (
    <nav aria-label="Pages" className="flex flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-2.5 text-sm text-muted">
      <span>{total === 0 ? "No results" : `${from}–${to} of ${total}`}</span>
      {pages > 1 && (
        <span className="flex items-center gap-2">
          {page > 1 ? <Link className={link} href={href(page - 1)} rel="prev">Previous</Link> : <span className={off} aria-disabled="true">Previous</span>}
          <span>Page {Math.min(page, pages)} of {pages}</span>
          {page < pages ? <Link className={link} href={href(page + 1)} rel="next">Next</Link> : <span className={off} aria-disabled="true">Next</span>}
        </span>
      )}
    </nav>
  );
}

// "Export CSV" for a list: `href` is the list's export route with the on-screen filters, so the file holds
// every matching row (not just the page shown). A plain link: it works without JavaScript and is never prefetched.
// With `excel`, a second link asks the same route for ?format=xlsx.
export function ExportLink({ href, label = "Export CSV", excel = false }: { href: string; label?: string; excel?: boolean }) {
  if (!excel) return <a href={href} className="btn-ghost" download>{label}</a>;
  return (
    <span className="inline-flex gap-2">
      <a href={`${href}${href.includes("?") ? "&" : "?"}format=xlsx`} className="btn-ghost" download>Export Excel</a>
      <a href={href} className="btn-ghost" download>{label}</a>
    </span>
  );
}

// Download links for a report: Excel or CSV for spreadsheets, PDF for sharing. `params` carries the on-screen filters.
export function DownloadButtons({ report, params, label = "Download" }: { report: string; params?: Record<string, string | undefined>; label?: string }) {
  const q = (format: string) => { const p = new URLSearchParams({ report, format }); for (const [k, v] of Object.entries(params ?? {})) if (v) p.set(k, v); return `/reports/download?${p}`; };
  return (
    <span className="inline-flex flex-wrap items-center gap-2" role="group" aria-label={label}>
      <span className="text-xs text-muted">{label}</span>
      <a href={q("xlsx")} className="btn-ghost" download aria-label={`${label}: Excel`}>Excel</a>
      <a href={q("csv")} className="btn-ghost" download aria-label={`${label}: CSV`}>CSV</a>
      <a href={q("pdf")} className="btn-ghost" download aria-label={`${label}: PDF`}>PDF</a>
    </span>
  );
}

// From/to date filter for a list. Keeps the other filters as hidden fields; the range lives in the address.
export function DateRangeForm({ from, to, hidden, label = "Dates" }: { from?: string; to?: string; hidden?: Record<string, string | undefined>; label?: string }) {
  return (
    <form className="flex flex-wrap items-center gap-2" aria-label={`${label} filter`}>
      {Object.entries(hidden ?? {}).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
      <span className="text-xs text-muted">{label}</span>
      <input type="date" name="from" defaultValue={from} aria-label={`${label} from`} className="input !w-auto" />
      <span className="text-xs text-muted">to</span>
      <input type="date" name="to" defaultValue={to} aria-label={`${label} to`} className="input !w-auto" />
      <button className="btn-ghost">Apply</button>
    </form>
  );
}

// Quick periods plus a from/to range, for lists that can filter on more than one date. `base` is the list address and
// `current` its other filters; `by` (optional) lets the person choose which date the range applies to.
export function DateFilterBar({ base, current, range, by, byOptions }: { base: string; current: Record<string, string | undefined>; range: { from?: string; to?: string }; by?: string; byOptions?: { value: string; label: string }[] }) {
  const presets = rangePresets();
  const hidden = { ...current, from: undefined, to: undefined, page: undefined };
  const active = Boolean(range.from || range.to);
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm" role="group" aria-label="Date filter">
      {byOptions && <form className="flex items-center gap-2" aria-label="Which date">
        {Object.entries({ ...hidden, by: undefined, from: range.from, to: range.to }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
        <label className="text-xs text-muted" htmlFor="date-by">Date</label>
        <select id="date-by" name="by" defaultValue={by} className="input !w-auto">{byOptions.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}</select>
        <button className="btn-ghost">Set</button>
      </form>}
      <div className="flex flex-wrap items-center gap-1.5">
        {presets.map((p) => <Link key={p.key} href={listHref(base, { ...hidden, by }, { from: p.from, to: p.to })} className={`rounded-full border px-3 py-1 transition ${range.from === p.from && range.to === p.to ? "border-primary bg-primary/10 text-primary" : "border-border hover:border-primary/40"}`}>{p.label}</Link>)}
      </div>
      <form className="flex flex-wrap items-center gap-2" aria-label="Custom dates">
        {Object.entries({ ...hidden, by }).map(([k, v]) => v ? <input key={k} type="hidden" name={k} value={v} /> : null)}
        <input type="date" name="from" defaultValue={range.from} aria-label="From date" className="input !w-auto" />
        <span className="text-xs text-muted">to</span>
        <input type="date" name="to" defaultValue={range.to} aria-label="To date" className="input !w-auto" />
        <button className="btn-ghost">Apply</button>
      </form>
      {active && <Link className="text-xs text-primary hover:underline" href={listHref(base, { ...hidden, by })}>Clear dates</Link>}
    </div>
  );
}

// Escapes % and _ so typed text is matched literally in LIKE searches
export const likeEscape = (s: string) => s.replace(/[\\%_]/g, (c) => "\\" + c);

export { default as Avatar } from "./ui/Avatar";
export { default as SubmitButton } from "./ui/SubmitButton";
export { default as ConfirmButton } from "./ui/ConfirmButton";

// Body of a slide-over "New …" panel: scrolling fields with a fixed Save / Cancel bar.
export function PanelForm({ action, closeTo, submit, error, hint, children }: { action: (f: FormData) => void | Promise<void>; closeTo: string; submit: string; error?: string; hint?: ReactNode; children: ReactNode }) {
  return (
    <form action={action} className="flex h-full flex-col">
      <div className="min-h-0 flex-1 space-y-4 overflow-y-auto p-5">
        {error && <Notice kind="error">{error}</Notice>}
        {children}
      </div>
      <footer className="flex items-center justify-between gap-3 border-t border-border bg-surface px-5 py-3">
        <p className="text-xs text-muted">{hint}</p>
        <div className="flex gap-2"><DrawerCancel href={closeTo} className="btn-ghost">Cancel</DrawerCancel><SubmitButton>{submit}</SubmitButton></div>
      </footer>
    </form>
  );
}

// A table header that sorts by its column. Clicking toggles ascending and descending; the page returns to 1.
export function SortTh({ label, field, sort, hrefFor, className = "pr-4" }: { label: string; field: string; sort: { key: string; dir: "asc" | "desc" }; hrefFor: (over: Record<string, string | undefined>) => string; className?: string }) {
  const active = sort.key === field;
  const next = active && sort.dir === "asc" ? "desc" : "asc";
  return (
    <th className={className} aria-sort={active ? (sort.dir === "asc" ? "ascending" : "descending") : "none"}>
      <Link href={hrefFor({ sort: field, dir: next, page: undefined })} className="inline-flex items-center gap-1 whitespace-nowrap hover:text-foreground" title={`Sort by ${label.toLowerCase()}`}>
        {label}<span aria-hidden className={active ? "text-primary" : "opacity-30"}>{active ? (sort.dir === "asc" ? "▲" : "▼") : "↕"}</span>
      </Link>
    </th>
  );
}
