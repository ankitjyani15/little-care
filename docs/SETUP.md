# Setup

## Local development (Phase 5)

Install Node.js 22.18+ (22.18+ on Node 22 or Node 24+ recommended) and npm. From this directory:

```sh
npm install
npm run dev
```

Open the URL reported by Vite, usually `http://localhost:5173`. Run `npm run test`, `npm run lint`, `npm run typecheck`, `npm run build`. `npm run preview` serves the built output. No environment variables required. The local schedule starts empty; use `+` to add fictional medicines, or explicitly load fictional samples in dev mode. Manage or card ellipsis opens edit/delete. Data persists in localStorage per browser/origin under `little-care:medicines:v1`. Use `/?preview=schedule`, `/?preview=empty`, or `/?preview=complete` for read-only visual fixtures; these do not read or modify saved medicines. Mark as taken completes a due occurrence and cancels its outstanding jobs. The page checks reminders every second while running, displaying simulated in-app messages only. Do not enter sensitive real medication data yet; localStorage is not encrypted or backed up.

Phase 1 registry DNS was unavailable. At the start of Phase 2 a matching npm lockfile and installed direct dependencies were present (`npm ls --depth=0` passed). Clean install was not rerun in Phase 2. Use `npm ci` when normal registry access is available.

## Production (deferred)

Phase 7 requires explicit approval, review of Supabase/Firebase/Vercel official docs, a private Supabase project with URL and publishable key, protected server credentials in backend secret store, Firebase web configuration, FCM service credentials, public web push information and deployment environment configuration. Do not put server secrets in frontend or Git. Exact names and setup steps will be provided at the beginning of Phase 7. No infrastructure configured yet.

## Phase 4 simulator (development only)

Open `http://localhost:5173/?simulator=1` (or the matching Vite URL). Choose **Load test schedule**, then **Next reminder** to move from 8:59 AM to 9:00 AM IST and see the initial reminder. Dismiss without taking, then select **+10 minutes** to see the one automatic follow-up. Taken updates progress and cancels remaining jobs. Reload to verify no duplicates. Load the schedule again to test Snooze instead. Simulator storage is tab-scoped and separate from the normal schedule; its reset does not delete the latter. No device notifications are sent.

## Phase 5 install and notification testing

Run `npm run build` and then `npm run preview` (usually `http://localhost:4173`). Use a separate origin/port from Vite development. The build emits `dist/sw.js` with a content-hashed precache list. Open the preview and select **Install & notifications** at the bottom of the schedule. Wait for Offline access ready. Use the available install prompt, or Chrome's menu > Install app / Add to Home screen if offered. Device notification permission is requested only by tapping Allow notifications; after permission is granted, Send test notification posts a generic OS/browser notification with no medicine data. It is not the scheduled reminder engine. Denied permission must be changed through browser/site settings.

For offline verification, load the preview successfully online, add a fictional medicine, disconnect and reopen/reload the same origin, then reconnect. Local records use localStorage, not the service-worker cache. First-time offline opening cannot work without a cached shell. If an update is waiting, close all app windows and reopen; no forced update while an edit is open. Do not clear site storage or unregister a worker unless you understand that clearing site data can delete local schedules.

A physical Android device must use a reachable **HTTPS** deployment (localhost is trustworthy only on the device running the server). A plain HTTP LAN address is not sufficient for normal service worker and notification permission testing. Phase 7 will provide the actual deployment URL. Browser and OS settings/installation support vary. No Firebase network registration, push subscription, or remote medicine dispatch is configured yet.

## Phase 6 notification preference

Use the header bell or Install & notifications at the bottom. Toggle Medicine notifications off or on; the switch and paused banner persist between reloads. While paused, due cards and manual Taken actions still work. When resumed, only future reminders are eligible; elapsed reminders and canceled snoozes/follow-ups do not replay. Browser permission is separate and is not revoked by pausing. Test the same flow using the development simulator; its preference is separate and reset restores the default. The built preview is required for browser/OS test and offline installation; real background medicine dispatch remains Phase 7.

## Phase 7 production setup started

Follow [PHASE_7_SETUP.md](PHASE_7_SETUP.md) for the owner provisioning checklist, public configuration values, private secret handling and deployment plan. Production integration and deployment are pending the setup gate.
