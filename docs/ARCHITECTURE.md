# Architecture

## Foundation and boundaries

React + strict TypeScript, Vite, Tailwind CSS tokens and Lucide. One main screen with an eventual bottom sheet; component-local state until shared state becomes necessary. Avoid adding a router or global state library unless a later phase justifies it.

- `src/config`: app defaults and (Phase 4) centralized notification templates.
- `src/types`: profile, medicine, schedule, occurrence and reminder job types; discriminated recurrence and ISO weekday convention.
- `src/services/contracts.ts`: provider-independent medicine repository reads/mutations, occurrence, notification, reminder and clock boundaries. Phase 4 implements local medicine management, occurrence completion and simulated reminder processing; production adapters remain deferred.
- `src/styles`: semantic Tailwind tokens and base accessibility.
- `src/App.tsx` / `src/pages/Home.tsx`: single-screen composition with live local-calendar labels, greeting, derived status, loaded local snapshot and sheet state. The local demo timer refreshes the date window and processes simulated jobs every second while running.
- `src/components`: reusable icon button, header, today/tomorrow cards, progress, empty states, accessible native-dialog sheet, medicine form, management and confirmation flows.
- `src/features/medicines/homePreview.ts`: fictional read-only fixtures and presentation helpers, isolated from the real local schedule in development preview routes. `localSchedule.ts` is pure persistence-independent materialization/CRUD logic; `medicineValidation.ts` validates input.
- `src/services/demo/localMedicineRepository.ts`: one versioned localStorage snapshot (`little-care:medicines:v1`); validates persisted schema, writes once per mutation, refuses malformed data. `ScheduleSnapshot` is provider-independent. Assumes one device/browser and normal single-tab usage; no multi-device sync or production authorization.
- `src/utils/displayDate.ts` and `calendar.ts`: timezone-aware calendar labels, local date/time conversion, weekday and UTC instant conversion. Default and current supported schedule zone is Asia/Kolkata.
- `tests`: isolated, dependency-free Node tests; later introduce browser/integration tests as needed.

## Future data flow

Phase 3: UI → local repository → pure schedule functions → versioned snapshot → derived presentation. New schedules create distinct occurrences for today/tomorrow and generate the next window at local midnight/when opened. Only generated occurrences are stored; no historical reconstruction for days when the app was closed. Schedule edits retire prior schedule revisions, preserve past/completed occurrence snapshots, cancel future untaken rows and start new revisions at the edit instant. Deletion soft-deactivates schedules, cancels open today/future rows and preserves completed/past history. Status display derives from UTC instant and taken timestamp; Phase 4 implements persisted completion and pending-job cancellation. Stored local data is not encrypted or cloud-backed. Production must implement equivalent transactions, authorization and concurrency controls.

UI → hooks/features → repository → local persistence (demo) OR authorized remote API (production). On change, generate distinct occurrences by schedule and UTC instant for the configured local calendar days. Snapshot medicine names for history; persist completion/cancellation, derive display status. Schedule revisions preserve old occurrence identities. A clock abstraction keeps demo time deterministic. Demo dispatch writes to a simulated notification surface, never real push services.

Production scheduler materializes occurrences and reminder jobs independently of open tabs. Atomic job claiming and latest taken-state checks prevent duplicate sends and stale reminders; FCM handles delivery, service worker presents supported notification actions. Network or provider failures surface explicitly; production never substitutes demo data. UI does not own service-role keys or authorize another user's data.

Design target, not implemented: transactional completion and cancellation, retry/reconciliation strategy, offline-safe actions, private pairing, RLS, token rotation and revocation. Verify all provider behavior in Phase 7.

## Phase 4 demo dispatch boundary

Schema v2 uses the existing key `little-care:medicines:v1` to migrate v1 history without erasing it; `ReminderSnapshot` includes schedules, job ledger and simulated deliveries. `src/features/reminders/reminderEngine.ts` implements pure reconciliation, stable job IDs, due processing and idempotent per-occurrence/delivery actions. `src/services/demo/clock.ts` provides system/manual clocks and `demoNotificationService.ts` creates simulated delivery records. The simulator uses separate sessionStorage keys.

Each check reads latest state, materializes dates, reconciles eligibility, processes due jobs chronologically and stores sent jobs alongside their simulated delivery records in a single snapshot. Explicit snooze replaces pending automatic follow-up. This is not a cross-tab or production transaction. See NOTIFICATION_FLOW for late/expired policies.

## Phase 5 PWA boundary

`public/manifest.webmanifest` defines root identity/scope/start URL, standalone mode, and original PNG icons. `scripts/build-pwa.mjs` hashes emitted index/bundles/manifest/icons and worker template and emits `dist/sw.js` with that cache version and exact allowlist. Worker precaches only the shell, handles same-origin GET root/index navigations and known static files, never runtime/user/API data. Cache-first shell keeps a consistent asset version. Worker waits for existing clients to close before activating an update, then removes only obsolete Little Care shell caches. No update-triggered reload of an open form. Separate dev origin has no registration.

`src/pwa/usePwa.ts` is the browser lifecycle adapter: secure context/feature checks, registration state, install prompt user gesture and fallback, standalone display, connection and notification permission changes. `PwaSettings` renders these as opt-in setup. Local generic notification via active worker registration is explicit and content-free; the worker ignores unsolicited push payloads and handles only its known local test tag with fixed root focus/open. No subscription, auth, production notification action endpoint, or external service until Phase 7. Foreground occurrence engine/localStorage are unchanged; cached app files are not encrypted medical storage.

## Phase 6 notification preference and UI refinement

The schema v3 local snapshot adds notificationsEnabled (defaults true when migrating valid v1/v2 data). The setter reads the latest snapshot, materializes the current date window, reconciles previous muted time before enabling, and commits preference and job/delivery ledger together. While muted, reconcile cancels pending jobs for elapsed occurrences and all pending snoozes, resolves active notifications as muted, and never dispatches. Future initial+follow-up pairs remain pending. Active cards and completion are independent of notification preference. Same-origin storage refresh observes updated preference; no claim of multi-tab atomicity or cross-device synchronization. OS permission is independent of this app setting. Generic local device test controls are gated by both enabled preference and permission; no remote token registration.

The header Bell/BellOff and footer setup entry open the same accessible settings sheet. Muted status has direct Turn on action. Simulator keeps its own snapshot/preference, reset restores default, no device test. Reminder presentation measures its height with ResizeObserver to preserve scroll access at narrow widths/long names. Cached formatters and active-ID sets reduce repeated work during one-second time checks. The app still uses localStorage only; production must check authoritative notification preference transactionally before dispatch.
