# Design system (locked)

Source of truth for colours is `src/app/globals.css` (light default, dark by choice or system setting). Do not change tokens, fonts or the shell structure without recording the decision in `docs/DECISIONS.md` and updating this file.

## Tokens

| Token | Light | Use |
|---|---|---|
| `--primary` / `--primary-dark` | #d4141b / #a80d12 (dark mode #ef4449) | Hifi red since 2026-12-18 (Phase 3): buttons, links, active chips, progress. White text on it is 5.4:1 |
| `--accent` | #f4a3a6 | Highlights on the dark sidebar |
| `--danger` | #9f1239 (dark #fb7185) | Errors: deeper crimson than the primary, always with an icon and words, never colour alone |
| `--nav` / `--nav-fg` / `--nav-strong` | sidebar colours | The staff menu's own colours. `[data-nav="light"]` (the default theme "Light") turns them into surface, grey and ink; "Midnight" keeps the navy. The sign-in page keeps `--sidebar` |
| `--sidebar` | #0f1230 | Dark navy sidebar |
| `--brand` | #e11d1d | The logo red, also errors and alerts |
| `--success` / `--warning` | #15803d / #b45309 | Status |
| `--background` / `--surface` / `--hover` / `--border` / `--muted` | #f8f4ec / #fffdf9 / #f1ebde / #ebe4d6 / #736d62 | Workspace (warm cream since 2026-11-15) |
| `--tint-blue` `violet` `orange` `green` `pink` `teal` `amber` `slate` | #2563eb #7c3aed #c2410c #047857 #be185d #0f766e #b45309 #475569 | Accent colours for modules and record types. They never carry meaning. Icon colour; the chip behind is a 12-18% `color-mix`. Each passes 4:1 on its chip (WCAG 1.4.11 needs 3:1). Dark mode has lighter values |
| `--danger` / `--info` / `--discovery` | #b81414 / #1d4ed8 / #6d28d9 | Semantic roles (with `--success`, `--warning`). Tailwind `brand` utilities (`text-brand`, `bg-brand/10`) map to `--danger`, so error text passes 4.5:1; `--brand` (#e11d1d) stays the logo red for direct CSS use |

Type scale (2026-11-15): 12 `text-xs` caption, 13 `text-small`, 14 `text-sm` body, 16 `text-base` lead, 20 `text-xl` section title, 24 `text-2xl` page title, 30 `text-3xl` display; weights 400, 500, 600 only. Spacing on a 4-pt grid (4, 8, 12, 16, 24, 32, 48). Radius: 8px fields and buttons, 12px cards, round for chips and avatars. Elevation: hairline border and surface contrast at rest; shadow only on hover lift, menus, drawers and dialogs. Benchmarks: Atlassian, Salesforce Lightning, Shopify Polaris, WCAG 2.2 AA (see `docs/DECISIONS.md`).

Classes `btn`, `btn-ghost`, `input`, `label`, `card` and `skeleton` are defined in `globals.css`. Animations: `slidein`, `fade`, `pop`, `confetti`, `shimmer`.

## Shell

Dark sidebar with module groups (dropdowns, a coloured icon chip per module, count badges for what waits for you) and, at the bottom, the signed-in person: picture, name, role, an account menu (My profile, two-step verification, change password, calendar feed, notifications) and a sign-out button. The top bar has only search, Create, theme and notifications. Navigation lives only in the sidebar: the pill tab strip that repeated it at the top and the level card at the bottom of the sidebar were removed at the owner's request. Level and daily goals remain on the dashboard. A thin progress bar runs across the top while a page loads. Module colours: `src/components/shell/nav-colors.ts`.

Interactivity: pages fade in on navigation; link cards and stat tiles lift on hover; a click anywhere on a table row opens its record (`RowClick`, only when the click is not on a control or a text selection; the real link stays for keyboard users); menu items nudge on hover; reduced-motion settings switch the motion off.

The dashboard hero uses the primary colour with a soft gradient (owner asked for a sample-style hero); a small floating Ask button sits bottom-right on every screen where the assistant is allowed.

## Tabs, stat icons (2026-11-15 refresh)

`Tabs` (`src/components/ui/Tabs.tsx`) is the underlined tab bar with a coloured icon and optional count, for screens on one subject (`ScreenTabs`, every `?tab=` page). `Chips` stays for filters. `Stat` shows a tinted icon chip. Both pick an icon and colour from the label through `guess` in `src/lib/tint.ts`; pass `icon` or `tone` to override. New tab lists should use `Tabs`, not `Chips`.

Client record header (2026-11-15): a card with avatar, status, primary contact (first person under the linked contact, or the contact itself) and quick actions that exist today: Call (tel link), WhatsApp (opens the person's own WhatsApp), Email, New project and New invoice (the last two open the existing form with the client pre-selected via `?client=`). Contact categories show "Client" where the stored value is CUSTOMER (`src/lib/contact-category.ts`).

Record icons (2026-11-15): `RECORD` in `src/lib/tint.ts` fixes one icon and accent per record type; `RecordIcon` draws the tile. Used in search results, notifications and the command palette; use it wherever a mixed list shows several record types.

Lists and keyboard (2026-11-15): `ListToolbar` (search, filters, actions on the right; extra filter forms go in as children) goes above every list, and all staff lists with a search use it except the Academy progress table, which has its own toggle; `SearchBox` carries `data-list-search` and a "/" hint. `KeyboardShortcuts` in the shell: "/" focuses the list search, J and K move between rows that open a record, Enter opens. Appearance menu (2026-11-15): the palette button in the top bar lets each person pick a background (cream default, cool grey, soft lavender, slate blue, soft sage; light theme only, sets `<html data-bg>`), light or dark, and comfortable or compact rows. Options and the pre-paint script live in `src/lib/appearance.ts`; the colour sets are in `globals.css`. Compact view: the Appearance menu sets `<html data-density="compact">` (saved as "hifi.density" in the browser, applied before first paint like the theme); `globals.css` then tightens table rows (about 34px instead of 53px), card padding and table avatars. Nothing else needs to opt in. Portals (2026-11-15): `PortalHeader` and `PortalNav` (icon tabs with counts) frame the client and vendor portals; every sidebar entry carries an icon from `ENTRY_ICON` in `nav-colors.ts`. WCAG 2.2: `scroll-padding-top` keeps focused items clear of the sticky bars, and buttons and button links are at least 24 x 24 px.

## Shared components (use these, do not copy markup)

`src/components/ui.tsx`: `PageHeader`, `Stat` (KPI card), `Badge`, `StatusBadge`, `Progress`, `Empty`, `Notice`, `Chips` (filter links with counts), `SearchBox`, `NewButton`, `ExportLink` ("Export CSV" link to a list's export route), `Pager`, `SortTh`, `Avatar`, `PanelForm` (body of a slide-over form; its Save button is a `SubmitButton`), `likeEscape`.
`Toaster.tsx` (2026-12-18): short messages bottom centre for a few seconds; `toast(message, kind)` from `src/lib/toast.ts` in the browser, or `redirect(withToast(href, key))` from a server action (keys only, see `TOAST_MESSAGES`). Use it for confirmations instead of a `?ok=` banner; keep `Notice` for errors that belong to a form. `Empty` takes `action={{ href, label }}` for the button that fills the empty state. `PageSkeleton` variants: `list`, `board`, `detail` (project page), `home` (dashboard, My day). Type floor: 12px (`text-xs`); only number badges on icons and keyboard hints go smaller. Task board (Phase 2): one meta line per card (assignee, High priority, countdown, at most one warning: open issues, then revision, then waiting), status and "Hand to" menus side by side, "+ Add task" at the foot of To do and In progress, and a List mode (`<TaskBoard mode="list">`) behind the `TaskViews` switch. Optional form fields go under `<details>` "More details: …" rather than a second page.
Phase 3 pieces (2026-12-18): `ProjectBadge` (initials tile in the project's colour) and `ProjectDot` (small dot beside a project name), both from `src/lib/project-color.ts` (12 colours, each 4.5:1 with white; no choice = a fixed colour from the id). `ProjectColorField` (radio swatches plus Automatic) for forms. `AvatarStack` (up to 4 faces then "+N", names for screen readers) for a project's team. Avatar hues are deep tones that never clash with the red. Lateness on work screens (overdue tasks, late projects, countdowns, timeline) is `warning` amber with words, never red; red stays for errors and money. Task board columns use `.task-col` with `--col` set to a status tint.
My week (Phase 4, `me/week/WeekBoard.tsx`): day columns are `.task-col`; drag uses pointer events on the window (mouse after 6 px, touch after a 350 ms hold), shows a floating copy and a red insertion line, and every card also has a "Plan for" select so the keyboard and screen readers can do the same. Day load bars are `role="progressbar"`, green, amber when nearly full, amber with "too much" in words when over. Weekend columns hide unless they hold work or are today.
`src/components/ui/SubmitButton.tsx` (pending "Saving…" state via `useFormStatus`, no double submit; also used by `FilesPanel` and `PhotoForm`), `ConfirmButton.tsx`, `ErrorView.tsx` (used by every `error.tsx`), `NotFoundView.tsx` (used by every `not-found.tsx`), `PageSkeleton.tsx` (`list` or `board` skeleton for section `loading.tsx`). `TaskCountdown.tsx` (a task's live time left as a pill: green, orange, red, solid Overdue; "Done on time" or "Done 2 h late" once finished; rules in `src/lib/task-deadline.ts`; used by My tasks, the board, the task list and the task panel).
`src/components/FilesPanel.tsx` `layout="gallery"` (2026-12-18): files as previews (picture thumbnails, videos with a play badge, PDF/XLSX/DOCX tiles) via the client `FileGallery.tsx`, a full-screen viewer (Previous/Next, arrow keys, Esc, "3 of 11", thumbnail strip, Download), a Download button on each tile and "Download all (.zip)" from 2 files up (`zipHref` in `src/lib/files-zip.ts`, route `/api/files/zip`, same read rule as one file, 300 MB ceiling). `zipName` names the zip. Use it wherever staff receive work files (task panel, content posts); the default `layout="list"` stays for documents.
`WaitClock.tsx` (how long work has waited for its project manager: amber, then solid red past the limit; used on the board and the task panel's Review box).
`src/lib/xlsx.ts` (`buildXlsx`: write an .xlsx with a bold header row, column widths and text-format columns; used by the Plan the week template; `xlsxDownload` wraps one sheet as a download response, and `reportXlsx` in `report-tables.ts` turns any report into one sheet per section plus an About sheet). Spreadsheet downloads use it rather than a new library.
`src/components/shell/NavProgress.tsx`: the top loading bar; it starts on any in-app link click, and `navStarted(href)` starts it for moves that are not links (row clicks, notifications, search results, filter dropdowns, closing a panel). `src/components/ui/Drawer.tsx`: slide-over panel (Escape, backdrop, X or a `DrawerCancel` link closes it; it hides at once and falls back to a full page load if the in-app navigation has not finished after 2.5 s, for example a slow server or a tab opened before a deploy). `src/components/ui/LineItems.tsx`: invoice and quote lines with live totals (description gets its own row when the editor is narrow, via a container query). `src/components/DocPreview.tsx`: live on-screen copy of the Modern Indigo and Minimal PDFs, used by the invoice and the proposal editors.
Contacts: `EditableSection` (pencil turns a block into a form that saves alone), `Editors` (phone/email rows, custom fields, shipping with copy-billing).

## List screen pattern

`PageHeader` (title, one-line purpose, primary action) → `Stat` strip → search plus `Chips` status filters (state in the URL) → table in `card !p-0` with tinted header and row hover → "New …" opens a `Drawer` via `?new=1`. Pager under the table ("x–y of N"), sortable headers with `SortTh`, and `ExportLink` in the header.

List engine (no client-side table component): `src/lib/list-params.ts` parses `q`, `sort`/`dir` (whitelisted per list), `page`, `status` (whitelisted), `from`/`to` and id filters with zod and falls back to defaults on bad input; `listHref` builds links that keep the other filters. `src/lib/lists.ts` holds each list's filter builder (`invoiceWhere`, `paymentWhere`, `leadWhere`, `quoteWhere`, `expenseWhere`, `auditWhere`), which checks the list's permission and applies record scope, so the page, its counts and its CSV export cover the same rows. `listExport` + `csvResponse` stream every matching row in batches of 1,000 (no page cap), with formula characters defused (`csvCell`), amounts as exact two-decimal strings beside a currency column, and no sensitive fields. A refused save redirects back with `?new=1&error=…` so the panel reopens with the message.

## Detail screen pattern

Back link, header with status badge, the key number (balance, term, stage) and primary actions, then sections. Destructive or rare actions sit behind a disclosure.

## Rules

- Sizes, radii and spacing come from the existing classes; no per-page overrides. Tables scroll horizontally inside their card, never the page.
- Every list has empty, loading (`loading.tsx` skeleton) and error states. `error.tsx` and `not-found.tsx` exist in `(app)`, `portal` and `vendor` (plus the root `not-found.tsx`); `loading.tsx` exists in `(app)` (generic) and in `finance`, `hr`, `leads`, `contacts`, `projects` (list skeleton), `pipeline` (board skeleton), `projects/[id]` (detail skeleton), `dashboard` and `me` (home skeleton).
- Colour is never the only signal: statuses carry a text label; progress bars carry `role="progressbar"`.
- Touch targets and keyboard: all controls are real buttons or links; panels close with Escape.

## Approved deviations from the original reference

The owner asked for a "sleek, modern, interactive, gamified" interface after the first version. Approved and implemented: module-coloured icon chips, slide-over panels, dashboard goals card, small gradients on progress bars. Gradients are not used elsewhere. See `docs/DECISIONS.md`.

## Adoption (measured 2026-10-13)

The kit above is correct but under-used, which is the main reason screens drift (`docs/REFERENCE_ERP_AUDIT.md`, RC1):
28 of 102 pages used `PageHeader` (73 wrote their own `<h1>`); 53 files hand-wrote `<table>` markup; 64 files inlined an error `<p role="alert">` instead of `Notice`. Since then the expenses, audit log and commissions pages moved onto the kit, and `Pager`, `SubmitButton`, `ConfirmButton` and `ErrorView` were added.

When you touch a page, bring it onto the kit: `PageHeader`, `Notice`, `Empty`, `StatusBadge`, `Stat`, `Chips`, `SearchBox`, `Drawer` + `PanelForm`. Do not restyle a page with one-off classes.

## Downloads, tabs and notices (2026-10-14)

`DownloadButtons` puts Excel, CSV and PDF links on a report (`/reports/download?format=xlsx|csv|pdf`); `ExportLink` takes `excel` to add an Excel link beside CSV. Detail pages with several concerns use `Chips` as tabs (`?tab=` in the address; each tab loads only its own data): My Profile, customer, vendor. Errors and confirmations use `Notice`; as of this date 32 page headers use `PageHeader` and 59 inline alert boxes were moved to `Notice`; about 40 pages still write their own header (those with actions or custom titles).

## Clickable figures

`Stat` takes `href`: the whole card becomes a link with an arrow, and must open the filtered list behind the number. Dashboard `Bars` rows take `href` the same way. Destination lists show `AppliedFilters` (removable filter pills and a back link) and accept `from=dashboard` / `src=dashboard`. `DateRangeForm` adds from/to dates to a list. Leave `href` off when the person cannot open the destination.

## Interaction standards (benchmark: Agentify ERP, adapted to server components)

These are the standards new and touched screens must meet. Components marked *planned* do not exist yet; build them once in `src/components/ui.tsx` (or `src/components/ui/`) and reuse them, never per page.

| Situation | Standard | Component |
|---|---|---|
| Page title | Title, one-line purpose, primary action on the right | `PageHeader` |
| Card with a heading | Title row with optional actions, then body | `Card` *(planned)* |
| Form field | Label (with `htmlFor`), required mark, hint, error under the field | `Field` *(planned)*; today `label` class + `htmlFor` |
| Submit | Button disables and says "Saving…" while pending; no double submit | `SubmitButton` (`src/components/ui/SubmitButton.tsx`; built into `PanelForm`) |
| Destructive or financial action (cancel, void, write off, reverse, reject, delete) | Confirmation dialog inside the action's form; `reason` adds a required reason field, read on the server with `readReason` (`src/lib/reasons.ts`) and kept in the audit log; `confirmText` makes the person type that exact text (sent as `confirmName`, re-checked on the server) before Confirm works, for permanent deletes | `ConfirmButton` (`src/components/ui/ConfirmButton.tsx`) |
| Result of an action | Error: `Notice kind="error"` at the top of the form or page; success: a short `Notice kind="ok"` or flash | `Notice` |
| List | Search, status chips, pagination with "x–y of N" (50 per page, `?page=` in the address), empty state with next step, export where the role may export | `parseListParams` (`src/lib/list-params.ts`) and the builders in `src/lib/lists.ts`, `Pager` at the bottom of the `card !p-0` table, `SortTh`, `ExportLink` to `<list>/export` |
| Key/value detail | Two-column definition list | `KV` *(planned)* |
| Money | Tabular figures, currency always shown | `formatMoney` (`src/lib/money.ts`) |
| Date ranges | Presets (this month, last month, quarter, year, custom) | the dashboard period picker; generalise to `DateRange` *(planned)* |
| Status | One tone map for all statuses (`STATUS_TONE`); colour plus text | `StatusBadge` |
| Loading | Skeleton matching the layout, per route segment | `loading.tsx` with `PageSkeleton` (`.skeleton`) |
| Errors | Friendly message, retry, link home, reference code; never the error text | `ErrorView` via `error.tsx` in `(app)`, `portal`, `vendor`; `NotFoundView` via `not-found.tsx` in the same three areas, plus the root |
| Dialogs and panels | Escape closes, focus moves into the panel, close button labelled | `Drawer` (focus handling to add) |

Added 2026-10-17: `SortTh` (sortable table header with `aria-sort`, address-driven, `src/lib/sort.ts`), `SavedViews` (personal saved filters on a list), `CommandPalette` (Ctrl K, in the shell), `ProjectTimeline` (Gantt bars with text alternatives). The `SIGNED` status uses the success tone.

Tokens stay as listed at the top (Hifi red primary, crimson errors, light menu by default). If a tone is missing (for example an info blue or tinted backgrounds for status), add a token to `globals.css` and record it in `docs/DECISIONS.md`; do not adopt the reference's teal palette or font.

## Naming screens (added 2026-11-12)

One rule, so nobody has to learn two names for one screen:

- **Screens that answer one question share one menu entry.** A screen group in `src/components/shell/screen-groups.ts` lists them; each screen passes `tabs={<ScreenTabs group="…" current="/its/route" />}` to `PageHeader`, and every screen in the group carries the group's title. Only tabs the person may open are shown, and a single visible tab shows no tab row.
- **The menu label is the page title, word for word.** Changing one means changing the other (`src/components/shell/nav.ts` and the screen's `PageHeader`).
- **Sentence case** everywhere: "My daily report", not "My Daily Report". Proper nouns keep their capitals (Hifi One, Clout Leader, Prospector, HR).
- **Short.** Three words at most where the name allows it; the `PageHeader` subtitle carries the detail, not the title.
- **"My" means the signed-in person; "Staff" or "Team" means everyone or your reports.** So My attendance / Staff attendance, My daily report / Staff daily reports, Time tracking / Team time tracking. Never "(all)".
- A screen's own name never repeats its menu group: inside Finance & accounting it is "Invoices", not "Finance invoices".

## Public website and partner pages (`src/app/(site)`)

The public site keeps its own scoped stylesheet (`site.css`, everything under `.hs`) and its HIFI blue primary. Since 2026-11-15 it shares the ERP's warm neutrals (cream `--hs-bg-soft`, warm borders) and the same eight icon tints (`--hs-t-*`, same values as `--tint-*`). Icons sit in tinted tiles: `<span className="hs-ico t-blue">`. Each service has one fixed icon and colour (`SERVICE_LOOK` in `_components/Blocks.tsx`: websites blue globe, social pink share, CRM/ERP violet layers, ads orange megaphone). Ticks are green. Partner page steps use `.hs-psteps` and its Solution checkboxes `.hs-checkgrid`; `.hs-steps` (careers) and `.hs-checks` (tick lists) are separate classes and must not be redefined.
