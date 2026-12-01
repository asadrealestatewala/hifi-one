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
Setup the owner must do once: `cd mobile && npx eas-cli init` (writes the project id into `app.json`), create a free Firebase project, add an Android app with package `co.hifimarketing.hifione`, save its `google-services.json` in `mobile/` (it is git-ignored), then upload the FCM service-account key to EAS (`eas credentials`). Until then the app works but receives no pushes. `PUSH_DISABLED=1` switches sending off on the server. Push does not work in Expo Go on Android; use the preview APK.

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

## Not built yet
Vendor portal in the app, expenses, payslips, offline mode, biometric unlock, password change / forgot password in the app.
Not verified on a device or emulator: the app type-checks (`cd mobile && npx tsc --noEmit`) and the server checks pass, but it has not been run on a phone.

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
