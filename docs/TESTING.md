# Testing

## Phase 1 checks

Native Node test checks demo configuration, 10-minute policy and the configured Kolkata date boundary: 3/3 passed. Typecheck, lint, production build and dev-server HTTP/module smoke check all passed on 24 December 2026 using locally available dependencies (see PROGRESS for clean-install limitation). These tests do not cover future functionality.

## Phase 2 verification

- Native tests: 9 total (3 foundation + 6 UI helpers); four distinct fixture statuses, tomorrow IDs/read-only presentation, chronological sort, progress and zero/complete cases, local greeting boundaries, Kolkata midnight/year rollover, 12-hour formatting.
- Browser QA using existing local Playwright + installed Chrome in responsive Android-sized emulation: 360×844, 390×844, 412×844 and desktop 1280×844. Asserted card/action counts, progress, no page errors or horizontal overflow, 44px minimum button targets, long name wrap at 360px, preview notice/dismiss, basic keyboard focus, no action buttons in tomorrow. Empty and complete variants inspected at 390px. Full-page screenshots in ignored `.visual-checks/`; not app assets. Physical Android testing is deferred; emulation is not a device test.
- Reproduce visually with `npm run dev`, responsive browser widths above, `/?preview=empty`, `/?preview=complete`. The fixture IDs and status are intentionally static; no real medicine is added or marked taken. Validate progress, local date, all statuses and action notices.

## Required regression matrix

## Phase 3 verification

- Native tests cover daily/weekly/once occurrence generation, future-only edits, delete preserving completed history, multi-time uniqueness, invalid fields, local reload and corrupt snapshot preservation, Kolkata midnight/year boundaries, status display boundaries, explicit sample loading. 20 tests total after final run. Phase 3 does not implement completion; tests simulate a previously completed record to verify history protection.
- Browser CRUD emulation with an isolated Chrome profile and a fixed local test date: add daily + two times, invalid empty/duplicate times, weekdays + empty selection, one-time date + past-date validation, edit future time/name, remove extra time, reload, Manage access for a later schedule, delete cancel and confirm, schedule count and no JS errors. Final browser checks at 360/390/412px confirmed no dialog overflow, final 12-hour display, save/reload and refined compact 44px-high CTA. Screenshots inspected from `.visual-checks/phase3/`. Browser emulation is not a physical Android device test.
- Reproduce with dev server from an empty separate browser profile. Add fictional schedule, inspect Today/Tomorrow, reload, edit via card overflow or Manage, confirm delete. Use `/?preview=schedule` specifically for the four static visual card states. The Taken control still announces Phase 4; no real reminders are dispatched.

## Remaining regression matrix

| Phase | Test cases |
|---|---|
| 2 | Completed: 360/390/412px layouts, taken/upcoming/due/overdue cards, empty schedule, progress and greeting |
| 3 | Completed: add daily, once, weekdays, multiple times; future edit; delete; reload persistence; today/tomorrow; local midnight and invalid form inputs |
| 4 | Completed: initial reminder; +10m follow-up; taken before follow-up and immediately before dispatch; snooze dedupe; repeat taken; independent daily occurrences; repeated scheduler calls |
| 5 | Implemented and browser-tested: permission denied/unsupported, install prompt/standalone presentation, offline shell/reconnect, generic local notification; physical Android and real occurrence notification actions deferred |
| 6 | Completed local audit: regression, responsive/keyboard/target sizing, reduced motion, offline/reconnect, build/lint/types and notification pause/resume; physical Android deferred |
| 7 | Expired/invalid/unauthorized actions, RLS negative tests, API failure without demo fallback, backend scheduling and retry, real Android closed-app push/taken/snooze, token revocation |

Android physical-device checks: Chrome permission opt-in/denial, installation and standalone, idle/locked screen, foreground/background/closed app, connectivity loss and reconnect, notification action support, no duplicate follow-up after taken. Record device/browser and observed delivery. Do not claim test results until executed.

## Phase 4 verification

- Native suite: 35/35, including 15 new tests covering timing, stable jobs, independent occurrences, repeated processing, Taken/snooze idempotence, dismiss, expiry, late jobs, CRUD reconciliation, migration, persistence and isolated simulator reset. Lint, typecheck and production build passed.
- Isolated Chrome/Playwright checks: normal local scheduler delivered initial, Taken updated progress, canceled follow-up and survived reload. Simulator verified initial, +10-minute follow-up, reload deduplication, independent completion, snooze and reset isolation. At 360/390px reminder button sizing/layout and card Taken after dismiss asserted. Visual review at 360/390/412px from ignored `.visual-checks/phase4/`.
- Reproduce with SETUP simulator steps. Normal mode uses system time: add fictional future medicines and keep the page open. No real notification permission, background execution or physical Android test was performed.

### One-second refresh refinement

36/36 native tests, lint, typecheck and build passed. Isolated Chrome/Playwright verified the open add form retained inputs across repeated checks, a scheduled item switched from Upcoming to Due and displayed its simulated reminder within two seconds of advancing the browser clock, no page navigations or duplicate deliveries occurred, and the simulator remained paused at manual time.

## Phase 5 verification

- Native test suite: 42/42 passed, including six new tests for secure capability/permission gating, manifest/PNG dimensions and maskable icon, worker install/activation scope, static-only fetch handling and safe push/click behavior. Lint, typecheck, production build passed. No credentials or added package dependencies.
- Built preview in regular Chrome workspace-based test profile: manifest parsed, Chrome installability diagnostics reported zero errors, actual beforeinstallprompt event provided the Install button, worker activated and cached shell. Temporary regular profile outside the workspace failed storage writes; workspace-based regular profile resolved this. In isolated Chrome: offline navigation/reload after one connected load, adding fictional medicine offline, local persistence across reload, returning online removed offline banner, only static known files in worker cache.
- Permission browser checks: default permission did not trigger automatic prompt; explicitly granting browser permission enabled Send test notification, notification API resolved. OS notification display was not observed in headless Chrome. Denied and unsupported states blocked permission/test actions; standalone display was emulated; native app install was not performed. At 360/390/412px checked setup sheet screenshots; 360/412px denied state checks asserted no horizontal overflow and 44px target sizing. Screenshots under ignored `.visual-checks/phase5/`.
- Before production claims, use a physical Android phone, HTTPS deployment, installation from browser, home-screen icon and standalone launch, first connected load, offline open and reconnect, notification permission grant/deny/re-enable, manual test in notification tray and tap behavior. Actual closed-app scheduled push requires Phase 7; do not treat foreground demo or local test as remote medicine notifications.

- Additional browser checks: synthetic install prompt was not invoked automatically, explicit click invoked it once, dismissal restored menu guidance; independent development server had no service worker registration and the isolated simulator had no PWA settings entry.

## Phase 6 audit — 25 December 2026

- Native suite 48/48: six new tests for mute-before-due, visible reminder resolution, canceled follow-up/snooze, manual completion, future resume, persisted closed interval, v2 migration and corrupt preference protection. All previous tests retained. Lint/typecheck/build passed. Essential text color contrast sampled: muted on canvas 4.87:1, brand-dark on white 5.36:1, success on success-soft 5.51:1, warning on warning-soft 4.63:1, overdue on overdue-soft 5.03:1. These checks are not a comprehensive WCAG certification.
- Dev browser integration: normal medication form validation and multiple times, keyboard switch via Space, Escape dismiss; mute persists after reload, due card still appears, manual completion when muted works, re-enable no old follow-up, future reminder and Snooze then Taken, no duplicate notification records. Same-origin second tab mute propagated via storage event. Edit, delete cancel/confirm and completed history retained. Manual-clock simulator mute active reminder/skip follow-up/reopen/enable next delivered; normal localStorage unchanged.
- Layout: emulated 320/360/390/412px, desktop 1280px; no horizontal overflow, visible settings buttons >=44px. Reviewed full-page grouped schedule, notification, setup sheet, paused and completed states under ignored .visual-checks/phase6/. Long 88-character medicine name at 320px wraps; measured notification clearance exceeds card height and all buttons >=44px. Tested built app in reduced-motion emulation.
- Built preview: dev simulator excluded even with simulator query; service worker active. Default permission, granted browser permission, test hidden when paused (permission remains granted). Offline reload preserved paused state, added a specific-weekday medicine while offline, required validation focus on first weekday, re-enabled, delivered local in-app reminder, Taken, reconnect, reload preserves v3 completion/preferences. No errors in exercised flows.
- Device testing still pending: actual Android install/standalone display, maskable icon appearance, OS notification permission and local test display/tap, local offline state and reload, mute/re-enable, app idle/locked/closed, and real scheduled push with Taken/snooze on supported devices. Phase 7 must use a reachable HTTPS deployment; assert one initial/one follow-up, latest preference/occurrence checks, no muted backlog/replay, and revocation/authorization across devices. Do not claim physical Android or OS delivery verified from browser emulation.

## Phase 7 planned production acceptance

Pending setup. Test clean dependency install, typecheck/lint/build and prior 48 local tests; migrations/RLS, unauthenticated and cross-profile access denial, private sign-in and device revocation, production configuration failure without demo fallback, server-side job idempotency/retry, occurrence revisions, completion and mute/resume (no replay), verified push actions, service worker update/offline shell and absence of secrets/private data in bundles, notification payloads, URLs or logs. Then repeat on deployed HTTPS with the recipient's consent on a physical Android phone (foreground, background, closed/locked, permission blocked, re-enabled, initial/follow-up, snooze and connectivity changes). No production tests have been run yet.

## Phase 7A local checks

52/52 native tests, lint, typecheck, build passed. New tests validate HTTPS hosted endpoint/public key parsing, reject unsafe URLs/secret keys, verify probe request method and headers plus errors. SDK installation and actual Auth gateway probe blocked by DNS; SQL migration not executed locally or remotely. After the owner runs migration, verify all five RLS flags, unauthenticated read/write denial, authenticated owner-only reads, cross-profile denial and server-only writes before enabling real data. No production repository has been wired.

## Phase 7B tests

57 native unit tests passed including five new cloud adapter tests (owner and response validation, normalized data, no device clock/owner argument, idempotent retry and serial order, failure/missing-migration behavior). Typecheck/lint/build passed. Remote database execution, auth login and client/RLS/RPC isolation are pending the second migration and private account provisioning. Expected tests: owner read/write via RPC only, direct client writes denied, unprovisioned account has no schedule, anon execute denied, add/retry multi-time once/daily/weekdays, edits preserve taken and prior snapshots, delete cancels untaken today/future, taken idempotent, mute skips elapsed while manual completion works, login remembered/revoked, signout hides private data, offline fails visibly without demo. Push delivery not implemented.

## Phase 7C notification verification gate

60 local native tests PASS (new Firebase configuration and push data validation, tag/actions, rejecting unknown/expired payloads); lint/typecheck/build PASS with single root worker and hashed Firebase SDK. SQL and Deno Edge runtime not available locally; must test remote procedure isolation/lease recovery, dispatch secret rejection, action token scope/expiry/replay, disabled names, device switch and signout, 429 retry/timeout unknown, initial/followup/snooze and mute. On physical Android over HTTPS test permission, registration, closed/locked and foreground display, no duplicate tag, Mark as taken, snooze, generic versus opted-in name text, network/permission/pause/resume and revoked device. FCM acceptance is not actual receipt; only physical test confirms display.

## Phase 7D deployment verification gate

63 local native tests include three deployment config tests: public env allowlist (secret rejection by omission), missing/demo config rejection, static build and root worker cache policy/ignore list. The cloud-mode config validator passed using ignored local env. After scheduler activation inspect active flag and recent cron job statuses via read-only SQL, and after deploy run vercel:check against stable HTTPS alias. A passing cron status is not proof of FCM delivery. Verify Android app actions on fictional data and background/locked conditions as previously documented. Owner must perform remote activation and report results.
