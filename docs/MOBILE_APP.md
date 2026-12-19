# Mobile app (Android first, iOS-ready)

Expo / React Native app in `mobile/`. It talks to the ERP through a small bearer-token JSON API at `/api/mobile/v1/*`
(`src/app/api/mobile/v1`, helpers in `src/lib/mobile-api.ts`). The website's cookie-and-server-action pages are untouched.

## What it does (v0.1, staff only)
Sign in (email or phone + password, then authenticator code when on), Home (task counts, clock state, unread), My tasks (open/done, move status with `tasks.edit`),
Attendance (clock in/out, breaks, last 14 days), Leave (balances, request, cancel), Inbox (notifications, mark read).
Vendors and partners are refused with a pointer to the web portal. Clients get the client area (below). Accounts that must change their password or set up two-step verification are told to do that on the website first.

## API
`POST login`, `POST mfa`, `POST logout`, `GET me`, `GET tasks`, `PATCH tasks/:id`, `GET|POST attendance`, `GET|POST leave`, `GET|POST notifications`, `POST|DELETE devices`.
- Sign-in uses `checkCredentials` in `src/lib/auth.ts`, the same code the website uses: normalised email/phone, per-IP and per-identifier limits, lockout after 5 failures, onboarding gate, audit entries.
- The token is the ordinary signed session token (12 hours, database session). Sign-out revokes it; deactivating a person ends it. The app keeps it in the phone's secure storage.
- Every route except `login` and `mfa` calls `requireMobileUser` (staff only, plus a named permission where the web page needs one). `src/lib/guards.test.ts` enforces this.
- Business rules are the existing services (`clockIn`, `requestLeave`, `changeTaskStatus` ...); mobile actions are audited with `via: "mobile"` where the audit has a payload.

## Run it
```
cd mobile && npm install
EXPO_PUBLIC_API_URL=https://hifimarketing.co npx expo start      # scan the QR code with Expo Go on the phone
```
Server side: nothing to configure beyond the existing `SESSION_SECRET`; deploy this branch as usual.

## Push notifications
Every in-app notification (`notify()` in `src/lib/notifications.ts`) also goes to the person's signed-in phones through Expo's push service (`src/lib/push.ts`, table `PushDevice`). Best effort: a failed push never blocks the action. Tapping one opens the Inbox.
Set up 2026-12-09: Expo project `hifi-one` under account `asadzaman` (project id in `app.json` `extra.eas.projectId`), Firebase project `hifi-one` with Android app `co.hifimarketing.hifione`. Its `google-services.json` stays git-ignored; the build machine copies it into `mobile/` (kept in the project files). The FCM V1 service-account key is uploaded in Expo (Credentials, Android). Original setup notes: `cd mobile && npx eas-cli init` (writes the project id into `app.json`), create a free Firebase project, add an Android app with package `co.hifimarketing.hifione`, save its `google-services.json` in `mobile/` (it is git-ignored), then upload the FCM service-account key to EAS (`eas credentials`). Until then the app works but receives no pushes. `PUSH_DISABLED=1` switches sending off on the server. Push does not work in Expo Go on Android; use the preview APK.

## Ship it (needs the owner's accounts)
1. Expo account, then `npx eas-cli login` and `eas build -p android --profile preview` for an installable APK (internal testing), or `--profile production` for a Play Store bundle.
2. Google Play Console developer account (one-time fee) to publish; signing keys are created and held by EAS. iOS needs an Apple Developer account (yearly fee) and a Mac is not required with EAS.
3. Replace the icon and splash in `mobile/assets` with the Hifi One brand.

## Support requests (groundwork)
`GET|POST support`: terms to accept and a waiting support request for company-owned phones. See docs/MONITORING.md (Company phones). Version 0.2.0 adds `react-native-webrtc` (a native module, so it needs a fresh `eas build`/APK, not Expo Go) and the Support screen. Untested on a device.

## Client area (v0.3.0)
Clients sign in with their client-portal account and get Home (outstanding balance, invoices, counts, project manager), Projects (progress,
client-visible tasks, shared comments, comment back), Approvals (project deliverables and social posts waiting for them: approve, request
changes, approve all posts), Requests (support requests: open, read, reply) and Inbox. Routes `/api/mobile/v1/client/*`, guard
`requireMobileClient` (client id from the session, never the request), service `src/lib/mobile-client.ts` over the same portal services
(`portal.ts`, `deliverables.ts`, `content.ts`, `support.ts`), so the team is notified exactly as for the web portal. Actions are audited with
`via: "mobile"`. `me`, `notifications`, `devices` and `logout` use `requireMobileAccount` (staff or client); staff screens stay `requireMobileUser`.
Who gets what: `src/lib/mobile-kind.ts`. The download page stops telling clients to use the portal once the offered version is 0.3.0 or newer.
Not in the app (use the website): invoice PDFs and receipts, proof pins on designs, agreements, quotes, meetings, brand assets.

## Team sections (v0.4.0)
Staff tabs now follow the role: **Home**, **Tasks**, the team section (**HR** or **My team**), **Approvals** and **Me** (Time, Leave,
Account and sign-out). The Inbox moved behind the bell at the top right of every staff screen, with the unread count. Which sections a
person gets is `staffSections()` and `isApprover()` in `src/lib/mobile-kind.ts` (pure, from the same permissions as the website); the
server checks the named permission again on every request. Service: `src/lib/mobile-staff.ts`, tests `src/lib/mobile-staff.integration.test.ts`.
- **Approvals** (`GET|POST approvals`): the same list as the website's Approvals page (`pendingApprovals`, every row). Leave, off-site and
  field work, employee requests (approve, decline with a reason, or take up), new staff and time corrections are decided on the phone through
  the owning services, with the same notifications; each is allowed only with the permission the web action needs. Vouchers, commissions,
  leads to close, deliverables and client requests show with "Open on website".
- **HR** (`GET hr/today` with `attendance.view_all`; `GET hr/people`, `GET hr/people/:id` with `hr.view`; `POST hr/people/:id` with
  `assets.custody`; `GET|POST hr/circulars`, `GET hr/circulars/:id` with `circulars.send`): today's board from `attendanceReport` (late,
  absent, not in yet, in, out for work, on leave, on a break, open and overdue tasks); the directory, 30 a page, with call, WhatsApp and email;
  a person's page (this month's attendance, leave balances, company items with issue and take back); text circulars to everyone or chosen
  departments, and who has read each. CNIC, bank details, documents and monitoring stay on the website.
- **My team** (`GET team`, `leave.approve`, for managers without `attendance.view_all`): the same board for their direct reports, and how
  many of their requests wait.
- Every decision and change from the phone is audited with `via: "mobile"`.
- Status bar fix: screens sit inside `react-native-safe-area-context`'s SafeAreaView (top and bottom). React Native's own SafeAreaView pads
  only on iPhone, so on Android the clock covered the header.

## Sales and Field sections (v0.5.0)

Staff now get one **Work** tab holding every team section their role allows (`staffSections` in `src/lib/mobile-kind.ts`). With one section
the tab is named after it; with several (Super Admin, COO) a switcher sits at the top. Home lists the same sections.

- **Sales** (`crm.view`): today's follow-ups (mine, due today or overdue, in the company's time zone), the day's goal against the targets on
  the website, and for `crm.view_all` the team's day. Leads list with search (30 per page, `leadScope`), a lead page with call, WhatsApp and
  email, "log what happened" (`logActivity`, then `mirrorLeadActivity`), next follow-up, and stage moves. Closed Won goes through
  `changeLeadStage` (`src/lib/lead-actions.ts`, shared with the website): an approval request without `crm.convert`. Add a lead uses
  `createLeadRecord` (same duplicate guard). Demo requests (`prospector.schedule_demo`) can be booked from the phone (`scheduleDemo`).
- **Field** (`field.capture`, `field.review`): today's count against the target, places to go back to, today's visits; "Log a visit" with
  camera photos (visiting card, premises) and the location read once on save. Visits are kept on the phone (`mobile/src/fieldQueue.ts`,
  app documents folder) and sent one by one to `POST /api/mobile/v1/field/visits` (same `recordVisit` and `clientRef` replay as the website).
  Managers see every agent's day (`fieldReport`).
- Routes: `/api/mobile/v1/sales`, `/sales/leads`, `/sales/leads/<id>`, `/sales/demos`, `/sales/demos/<id>`, `/field`, `/field/visits`. All audited with `via: "mobile"`.

## Projects, Support and Content (v0.6.0)

Services in `src/lib/mobile-work.ts`, each checking the permission the matching web page or action checks.

- **Projects** (`projects.view`; also shown with only `support.view`, because Support sits inside it): my open projects (`projects.view_all`:
  all) with progress, late tasks, client requests waiting and deliverables with the client. A project page lists open tasks (late first);
  the project manager (or `projects.manage`) with `tasks.edit` can reassign a task to someone on the team (`bulkEditTasks` assign, then
  `taskAssigned`). Client requests are accepted as a client-visible task or declined with a reason through `POST /approvals` with kind
  `clientRequests` (`approveRequest` / `declineRequest`; only the project manager or `projects.manage`). They also appear in the Approvals tab.
- **Support** (`support.view` to read, `support.manage` to reply or change status): active, mine and resolved requests, the thread with
  internal notes marked, reply to the client or add an internal note (`staffReply`), set the status (`setSupportStatus`). Audited
  `support.reply` / `support.update`.
- **Content** (`content.view`): the week's posts (any week, within `contentWhere`) and posts waiting on me; a post's caption, brief and
  history; the next workflow steps through `transition` (`content.manage` for review moves, `content.publish` for Scheduled and Published,
  reason required to send back). Editing captions and media stays on the website.
- Routes: `/projects`, `/projects/<id>`, `/support/requests`, `/support/requests/<id>`, `/content`, `/content/<id>`.

## Company overview, Finance, Partners and Me extras (v0.7.0)

Services in `src/lib/mobile-office.ts`. Money is read-only on the phone: nothing records a payment, posts a voucher or touches the ledger.

- **Overview** (`dashboard.executive`): money received this month and overdue (only with `finance.view` as well), profit this month per
  currency, new leads, active projects, staff in today, and what is waiting. Same loaders as the website dashboard (`dashboard-home.ts`).
- **Finance** (`finance.view`): received today and this month, unpaid invoices by age (`loadReceivablesAging`), overdue invoices oldest
  first with tap-to-call, and vouchers waiting (shown only with `expenses.review` or `expenses.approve`; decided on the website).
- **Partners** (`partners.manage`): new inquiries (mark replied or closed, `updateInquiry`), new applications (reject with a reason that is
  emailed, `rejectApplication`; approving sets type, rate and Solutions so it opens the website), certificates expiring within 30 days.
  ID documents and bank details never reach the phone.
- **Me**: Payslips (`self.payslip`, own lines from approved runs only), Commission (`commissions.own`, `statementFor`), Expenses
  (`self.expense`, own vouchers and a claim form through `submitVoucher`, reviewers notified). No receipt photo: the website has no receipt
  storage yet either.
- A Super Admin (every permission) gets every section in the Work switcher: Overview, Sales, Field, Projects, Content, Finance, HR, Partners.
- Routes: `/owner`, `/finance`, `/partners`, `/me/payslips`, `/me/commissions`, `/me/expenses`. All writes audited with `via: "mobile"`.

## Automatic updates (from v0.4.0)

New screens reach phones without a reinstall. The app (`expo-updates`, runtime version `"1"`) asks `GET /api/app-updates` each time it
opens, downloads a live update in the background and shows "New screens are ready. Restart now"; otherwise it uses them from the next start.

- **Make a package:** raise `version` in `mobile/app.json`, then `node scripts/pack-app-update.mjs` (runs `expo export --platform android`
  and zips it with `app-update.json`). Output: `mobile/dist-update/hifi-one-update-<version>.zip` (12 MB limit).
- **Publish:** Settings → Mobile app → Automatic updates (permission `app.publish`): upload, then "Send to phones". Exactly one update is
  live per runtime version. "Go back to installed version" sends a signed roll-back to the screens inside the APK. Each step is audited
  (`app_update.upload`, `.go_live`, `.roll_back`, `.delete`).
- **Signing:** the server makes its own RSA key on first need (`STORAGE_DIR/app-updates/signing`, never copied anywhere). Every manifest and
  directive is signed; the app holds the certificate (`mobile/certs/app-updates.pem`, from `GET /api/app-updates/certificate`) and refuses
  anything else. Back up that folder with the other stored files: if the key is lost, every phone needs a new APK.
- **Public routes:** `/api/app-updates` (manifest, protocol 1), `/api/app-updates/assets/<id>/<key>` (only files the manifest names),
  `/api/app-updates/certificate`. They need no sign-in because the content is signed and holds no data.
- **What still needs a new APK:** anything native (a new library with native code, a new phone permission, the app icon). Then raise
  `runtimeVersion`, build an APK, upload it under Versions and offer it. `me` returns the offered version (`app.android`); when it is newer
  than the installed app, the app shows "Install" with one tap to `/api/app/android`.
- 0.4.0 already includes the camera/photo picker and location modules so the Sales and Field phases can arrive as automatic updates.

## Every login and every website screen (v0.8.0, runtime "2")

One app for everyone: staff, Clients, partners and vendors sign in (`mobileKind` in `src/lib/mobile-kind.ts`; investors and a client or
vendor login without its record are still refused). The app keeps its phone screens and adds a **Menu** tab with every website screen the
person may open, opened inside the app as the website page, already signed in. A module added to the website menu (`src/components/shell/nav.ts`)
appears in the app at once, with no release.

- **Menu:** `GET /api/mobile/v1/menu` (`appMenu` in `src/lib/app-menu.ts`): staff get `visibleNav(permissions)`; Clients, partners and vendors
  get their portal's menu (influencer posts and agreements only when the Client has them; partner schools and invoices only under resale or
  billing terms). Partners need an active earner record.
- **Signed-in pages:** `POST /api/mobile/v1/web-session {path}` answers a one-minute, one-use link (`appWebCode` in `auth.ts`, JWT with
  purpose `app-web`, session id under `s`, never `sid`). The in-app browser opens `/api/app/web-login?code=&next=`, which redeems it once
  (`redeemAppWebCode`, `claimOnce`), checks the session is live, sets the website cookie for that same session and redirects to the path
  (`safeNextPath`: this site only). Audited as `auth.app_web`. `userFromToken` now refuses any token that carries a `purpose`.
  Signing out anywhere ends both. When the website asks to sign in again (cookie ended), the app repeats the hand-over once more, then stops.
- **Computer-only pages:** `COMPUTER_ONLY` in `src/lib/app-web.ts` (payroll, books, journals, recording payments, bank accounts, monitoring,
  staff documents and records, own profile with bank details, partner ID details). Inside the app (user agent contains `HifiOneApp/`) the
  middleware shows `/on-computer` instead and refuses writes; the app also stops before loading them and marks them "Computer" in the Menu.
- **Inside the app** the page gets `data-in-app` on `<html>` before it draws, and the website's phone tab bar hides (`data-phone-tabbar`).
  Links to other sites, `tel:` and `mailto:` open on the phone; files (PDF, exports, `/api/files/`) open in the phone's browser through a
  one-use link of the same session, because Android's in-app browser cannot save files. Without internet the page says so; phone screens keep working.
- **Tabs:** staff and Clients get Menu as the last tab; partners and vendors get Home (their portal), Updates (inbox) and Menu. An inbox
  notice with a link to a Hifi One page has an Open button that opens it in the Menu tab.
- `react-native-webview` is added (native), so 0.8.0 is a new APK with runtime version `"2"`; 0.7.x updates do not reach it and it needs its
  own updates (pack with runtime "2").
- Not yet: meetings and calls inside in-app pages (microphone and camera for web pages are not granted), offline for web pages.

## Offline work, Mail and the sync bar (v0.9.0, runtime "2", an automatic update)

- **Every phone screen reads offline:** `useLoad` keeps each screen's last answer on the phone (`mobile/src/cache.ts`, per signed-in
  person, newest 300, wiped on sign-out) and shows it when the server cannot be reached. Without a signal the app also opens with the
  last person's saved copy instead of asking to sign in again. Refusals (4xx) never keep showing an old copy.
- **One Outbox:** `mobile/src/outbox.ts` holds JSON actions done offline, oldest first, each with its own `clientRef`. Sent when the
  app returns to the front, every 30 s while something waits and when a request succeeds again. No signal, 401, 408, 429 or 5xx: stop
  and retry later in order. Other refusals keep the server's reason under **Needs your attention** (Try again, Remove). Actions older
  than 30 days stop retrying. Field visits keep their photo queue (`fieldQueue.ts`); `syncAll()` sends both.
- **Server side, once only:** `oncePerClientRef` (`src/lib/mobile-outbox.ts`, table `MobileReceipt`, unique per person and clientRef)
  answers a repeat with the first result; a refusal frees the id so a corrected action can go. Job `mobile_receipts_purge` forgets
  receipts after 45 days.
- **Sync bar** at the top: "Offline: N waiting to send", "Sending", "All synced", "N need your attention". Signing out with unsent
  work asks first.
- **Field agents:** the day (target, revisits, outcomes) comes from the saved copy offline; "Plus N saved on this phone" counts
  visits not yet sent.
- **Mail (staff mailbox members):** envelope button in the header with the unread count. `GET /api/mobile/v1/mail?box=&folder=`
  (newest 50 conversations of one mailbox), `GET|POST /api/mobile/v1/mail/threads/<id>` (read, marks read; archive, unarchive,
  unread), `POST /api/mobile/v1/mail/send` (through the Outbox, `clientRef` required). Service `src/lib/mobile-mail.ts` reuses
  `mailboxes.ts` (membership is the only way in; send rights and hourly limit as on the website). Text only: attachments and HTML
  stay on the website. New mail alerts are the existing mailbox notifications (push once Firebase is set up). `me` returns
  `mail: { mailboxes, unread }`.
- Ships as automatic update `hifi-one-update-0.9.0.zip` (runtime "2") on top of the 0.8.0 install; no native change.

## Not built yet
receipt photos on expense claims, offline mode beyond field visits, biometric unlock, password change / forgot password in the app.
Not verified on a device or emulator for 0.5.0 to 0.7.0: the app type-checks (`cd mobile && npx tsc --noEmit`) and the server checks pass, but these screens have not been run on a phone.

## Distribution

**Publishing a version (no server access needed):** Settings → Mobile app (permission `app.publish`; Super Admin has it). Choose the APK, type its
version and "What's new", Upload. The browser sends the file in 8 MB pieces (under nginx's 16 MB limit, so no server setting changes) to
`/api/app-releases`; the server appends them to `STORAGE_DIR/app-releases/<id>.apk`, checks the size and that it is an Android app (zip with
`AndroidManifest.xml`), and records its SHA-256. The first version uploaded goes live by itself; later ones wait until someone presses
"Offer on website". Older versions are kept so the owner can switch back; the current one cannot be removed. Every step is audited
(`app_release.*`). Service and rules: `src/lib/app-releases.ts`, tests `src/lib/app-releases.integration.test.ts`. Include `STORAGE_DIR` in backups.

**Where people get it:** the public page `/site/app` ("Get the app" in the website header, mobile menu, footer and a band on the home page)
shows the current version, size, date, "What's new", a QR code for visitors on a computer, install steps and the checksum. The download button,
the QR code and the ERP account menu (**Get the Android app**) all go to `/api/app/android`, which streams the current version as
`hifi-one-<version>.apk` and counts the download. With no uploaded version it falls back to `ANDROID_APK_URL` (https) or the hand-placed file
`public/downloads/hifi-one.apk`, and answers 404 "not published yet" when neither exists.

**Building the APK without GitHub Actions:** any Linux machine with JDK 17+ and the Android command-line tools:
`cd mobile && npm ci --legacy-peer-deps`, drop `googleServicesFile` from app.json if there is no Firebase file,
`npx expo prebuild --platform android --no-install`, then in `android/`: `./gradlew assembleRelease -Pandroid.enableMinifyInReleaseBuilds=false`.
The file is `android/app/build/outputs/apk/release/app-release.apk`. If Maven Central answers 429, point Gradle at Google's mirror
(`https://maven-central.storage-download.googleapis.com/maven2/`) with an init script. The build is debug-signed and push is not enabled.

## iPhone: the website on the Home Screen (no App Store)

iPhone users open hifimarketing.co/login in Safari, tap Share, then Add to Home Screen. Steps are on /site/app (`#iphone`; iPhones see them
first). What makes it feel like an app:
- `appleWebApp` and `viewport-fit=cover` in `src/app/layout.tsx`, the existing manifest (`src/app/manifest.ts`) and icons; `body` pads for the notch.
- Home Screen icon: every page (ERP and website) names `/icons/apple-touch-icon.png?v=N` (the red H brand mark), with copies at `/apple-touch-icon.png`
  and `/apple-touch-icon-precomposed.png` for phones that only look there. If no icon loads, iPhone draws a plain letter tile, and it
  never refreshes a Home Screen icon: after an icon change people remove the icon and add it again. Bump `?v=` when the mark changes.
- **Phone tab bar** (`src/components/shell/PhoneTabBar.tsx`, below the `md` width only, in any browser): staff get Home, Tasks, Work, Approvals
  and Me, where Work holds the same sections as the Android app (`staffTabs`, `webSections` in `src/lib/mobile-web-nav.ts`), each opening the
  website screen that serves it; Clients get Home, Projects, Approvals, Requests and Inbox (`CLIENT_TABS`). Computers keep the sidebar only.
- **Alerts** (Web Push): `src/lib/web-push.ts`, route `/api/web-push` (GET public key, POST subscribe, DELETE unsubscribe; session, same-site,
  refused while viewing as someone else, audited `alerts.device_on/off`), table `WebPushSubscription`. `notify()` sends to these as well as to
  the Android app. `public/sw.js` shows the alert and opens its link (a Client's alert only ever opens a `/portal` screen). In the installed app
  a card offers "Turn on alerts" once (Apple only allows the request on a tap); the Notifications pages have "Alerts on this device" to turn
  them on or off. On iPhone this needs iOS 16.4 or newer and the Home Screen icon, not a Safari tab.
- Keys: `WEB_PUSH_PUBLIC_KEY` and `WEB_PUSH_PRIVATE_KEY` if set, otherwise made once in `STORAGE_DIR/web-push/vapid.json`. `PUSH_DISABLED=1`
  stops sending, as for the app.
- Not possible on iPhone this way: location while closed, and long offline queues (iPhone may clear a web app's storage after weeks unused).

## Toasts (v1.1.0, runtime "2", an automatic update)

`mobile/src/toast.tsx`: `showToast(message, kind)` draws a short message above the tab bar for 3 s (errors 6 s) and reads it out to
screen readers; `ToastHost` sits in `App`. Used when a task's status changes (My tasks) and when an approval is decided, matching the
website's toasts (`src/lib/toast.ts`). No native change, so it ships as `hifi-one-update-1.1.0.zip`.

## Hand to and My team (v1.2.0, 2026-12-18)

Friendliness Phase 2 in the app. On a project, a manager's "Reassign" is now **Hand to…** (same `POST /api/mobile/v1/projects/:id`
`{ action: "assign" }`, same rules) and confirms with a toast ("Handed to Sara"). The Tasks screen gains a **My team** chip, shown only
when something is waiting: `GET /api/mobile/v1/tasks?show=team` returns the open tasks the person has handed to others (projects they
manage or tasks they created, `src/lib/team-work.ts`), longest held first, with "Held for 3 days" in red from three days. Every
`/tasks` response now carries `teamWaiting`. No native change, so it ships as `hifi-one-update-1.2.0.zip` (runtime "2"); older
app versions ignore the new field.

## Hifi red and project colours (v1.3.1, 2026-12-18)

Friendliness Phase 3 in the app. The app's primary is Hifi red (#d4141b) and errors a deeper crimson (#9f1239), the same as the
website. Late tasks and projects are amber, not red, and cards are a little rounder. Projects show a dot and progress bar in the project's colour (`color` on `GET /api/mobile/v1/projects`, from
`src/lib/project-color.ts`). No native change, so it ships as `hifi-one-update-1.3.1.zip` (1.3.0 was an earlier pack of the same change; upload 1.3.1) (runtime "2"). The notification
colour in `app.json` is native and changes only with the next store build.

## My week (v1.4.0, 2026-12-19)

Friendliness Phase 4 in the app. Tasks gains a **My week** chip: the person's own tasks by planned day plus "To plan", the same
plan as the website. Press and hold a card, then drag it onto another day (`PanResponder` from React Native itself, no new native
library), or tap **Plan** and pick a day. `GET /api/mobile/v1/week?week=YYYY-MM-DD` and `POST /api/mobile/v1/week`
`{ taskId, date | null, index?, week? }` (answers with the fresh week). No native change: `hifi-one-update-1.4.0.zip`, runtime "2".
