# Phase 7 - Production setup (credential gate)

Started 25 December 2026. Production is not connected or deployed yet. Keep the existing local/demo flow separate from production; no demo data or silent fallback in a production build.

## Proposed deployment

- Vercel: static Vite/React build (`npm run build`, output `dist`), stable HTTPS production origin. Import a dedicated private Git repository, or deploy from the project directory via the authenticated Vercel CLI. Do not accidentally publish the parent workspace repository.
- Supabase: Postgres, Auth, RLS, authenticated RPC/Edge Functions, private device registrations and server-owned notification job ledger. Use Cron/pg_cron and pg_net to dispatch due jobs through a protected Edge Function. Prefer invoking the function only when work is due. Claim jobs atomically, honor mute/resume and latest completion and device state, handle retry/expiry safely and retain only necessary data.
- Firebase Cloud Messaging: web push to the already-installed app's service worker, including background delivery under supported browser/OS conditions. Use FCM HTTP v1 with server-side service-account credentials; never expose those credentials to the client. Ensure one service-worker registration and one notification per eligible dispatch.
- Continue the one-second frontend clock/status update without reloading the page or querying the database every second. Server scheduling is independent of an open tab.
- Private access: recommend a one-time sign-in to a single authorized account with a remembered session and no public registration. Confirm intended account/device ownership and consent before production integration. Keep push text generic by default unless the recipient specifically opts in to displaying medicine names on the lock screen. No remote access to another person's health information without their consent.

## Owner checklist

### A. Supabase (https://supabase.com/dashboard)

1. Create a new project (e.g. little-care), choosing a nearby available region and plan. Keep the database password in a password manager.
2. Obtain Project URL and the **publishable** key from the project's Connect/API Keys settings. These are the only Supabase values needed in the frontend configuration.
3. Once implementation is ready, run reviewed migration SQL in SQL Editor, configure private Auth and deploy Edge Functions and Cron. No database password or privileged key needs to be shared in chat.

### B. Firebase (https://console.firebase.google.com/)

1. Create a project; Analytics is optional and not needed for this app. Spark is sufficient for FCM.
2. Register a Web app. Copy the web SDK configuration object (apiKey, authDomain, projectId, storageBucket, messagingSenderId, appId; measurementId only if present).
3. In Project settings > Cloud Messaging, ensure FCM HTTP v1 is enabled and generate Web Push certificates if not already present. Copy only the public VAPID key.
4. Later create a restricted service account for sending FCM messages and store the JSON credentials directly in the backend secret store. Do not paste or upload its private key in chat and do not add it to the repository.

### C. Vercel (https://vercel.com/)

1. Use an existing or new personal Vercel account. Create a dedicated private GitHub repository if using Git-based deployment, or choose the Vercel CLI instead. Share the repository URL and intended branch if using Git.
2. Import and deploy only after production integration and tests are ready. Vercel automatically detects Vite; configure only public frontend environment variables in this static frontend project. Use the stable production URL (default vercel.app domain is fine).
3. After deployment, set the exact authorized production origin/auth redirect URLs and test on the recipient's physical Android device after explicit consent.

## Configuration boundaries (names proposed, not yet implemented)

Frontend (public build variables):
- VITE_SUPABASE_URL
- VITE_SUPABASE_PUBLISHABLE_KEY
- VITE_FIREBASE_API_KEY, VITE_FIREBASE_AUTH_DOMAIN, VITE_FIREBASE_PROJECT_ID
- VITE_FIREBASE_STORAGE_BUCKET, VITE_FIREBASE_MESSAGING_SENDER_ID, VITE_FIREBASE_APP_ID
- VITE_FIREBASE_VAPID_PUBLIC_KEY

Backend (secret settings only):
- FIREBASE_SERVICE_ACCOUNT_JSON (minimal FCM-send permission; never VITE_ prefixed)
- REMINDER_CRON_SECRET (random dedicated invocation credential; store in Edge Function secrets and Supabase Vault)
- Supabase's server-side privileged credentials provided by the hosted runtime, not copied into the frontend.

Never use actual credentials in docs, client code, build artifacts, tracked files, screenshots, chat, or logs. Ensure sensitive data and keys are excluded from source control and production client bundles. Public config is not authorization; enforce RLS and explicit device authorization.

## Cost and reliability review

Checked official docs on 25 December 2026. Personal Vercel hosting, Firebase FCM and Supabase free-tier capacity should be enough to initiate testing. Free tiers have limits and the Supabase Free plan may pause after a week of insufficient database activity; production users should not rely solely on a free-tier notification service for important medication reminders. Verify quotas again at deployment. No payment or upgrade has been authorized. Vercel Hobby scheduling is not appropriate for a once-a-minute dispatch schedule, so it is not used. An active per-minute scheduler can perform approximately 43,200 checks in a 30-day month; aim to invoke Edge Functions only when needed. Network, OS notification permission, device power restrictions and delivery service availability affect notification timing; minute-level and ten-minute follow-ups are scheduling targets, not guarantees.

Official references:
- https://supabase.com/docs/guides/api/api-keys
- https://supabase.com/docs/guides/cron
- https://supabase.com/docs/guides/functions/schedule-functions
- https://supabase.com/pricing
- https://supabase.com/kb/faqs/platform/free-project-pausing
- https://firebase.google.com/docs/cloud-messaging/js/client
- https://firebase.google.com/docs/cloud-messaging/send/v1-api
- https://firebase.google.com/pricing
- https://vercel.com/docs/frameworks/frontend/vite
- https://vercel.com/docs/cron-jobs

## Gate before implementation

Owner supplies public configs, chooses private access and notification privacy preference, confirms hosting path. Then implement migrations/RLS and auth; backend scheduling/FCM and secure notification actions; production adapters/settings and service-worker integration; regression/security checks; deploy and verify real Android delivery. Physical-device acceptance requires testing scheduled notifications with app open, backgrounded and closed/locked, completion, ten-minute follow-up, snooze, mute/resume, revocation and failure visibility. No provider resources created or secrets requested in this setup step.

## Phase 7A - Supabase public configuration received

The owner's hosted project URL and publishable key are now stored in the ignored local `.env.local` using Vite's `VITE_SUPABASE_URL` and `VITE_SUPABASE_PUBLISHABLE_KEY` names, rather than the Next.js prefixes. Do not copy values into tracking docs or commit local environment files.

1. Open the existing Supabase project, go to **SQL Editor > New query**, and copy the entire contents of `supabase/migrations/202612250001_private_database_foundation.sql` into the editor. Run once. It is a transaction, has no sample rows, enables RLS on all five tables and denies direct client mutations. No profiles are automatically provisioned. Do not run on a project with conflicting existing tables; the SQL intentionally fails rather than dropping existing objects.
2. In Table Editor confirm profiles, medicines, medicine_schedules, medicine_occurrences, reminder_jobs exist. In SQL Editor, the read-only check below should report RLS enabled for all five:
   ```sql
   select tablename, rowsecurity from pg_tables
   where schemaname = 'public'
     and tablename in ('profiles','medicines','medicine_schedules','medicine_occurrences','reminder_jobs')
   order by tablename;
   ```
3. From a terminal with normal internet access in the project folder run `npm install @supabase/supabase-js --save-exact`, then `npm run supabase:check`. The latter probes only Auth settings via public key, not access to medicines or automated reminder dispatch.
4. Confirm private access preference before creating a profile: recommended single authorized account, privately chosen credentials, remembered session, no public registration. Notification preferences default off and medicine-name display defaults off in the cloud schema until affirmative consent. No real health data should be entered yet.

Status: config and migration prepared locally; no actual provider resource changes or connection verified. Local terminal cannot resolve either the Supabase hostname or npm registry; the SDK install did not complete. The config/probe is deliberately not used by the existing demo UI. Do not deploy the existing demo as a production app.

## Phase 7B - private sign-in and cloud schedule

The owner confirmed the foundation migration and Supabase SDK installation. The package is present and locked. The second migration, front-end repository and login are ready, but live access is not verified yet.

1. In the same Supabase project SQL Editor, run the entire `supabase/migrations/202612250002_private_medicine_rpcs.sql` exactly once. It adds the authenticated RPCs and a private idempotency ledger. No direct client writes or public execute grants.
2. In Authentication settings, disable Allow new users to sign up and anonymous sign-ins. Keep email/password sign-in enabled. In Authentication > Users, use the dashboard's Add user/Create user flow for Lakshu's account with her permission. Use credentials chosen privately; do not put them in code, chat, docs, or environment variables. Confirm email ownership before marking a user confirmed. Public signup remains disabled.
3. Copy the created user's UID in the dashboard. In SQL Editor run the following, replacing the placeholder with the actual UID locally:
   ```sql
   insert into public.profiles (id, display_name)
   values ('PASTE_USER_UID_HERE'::uuid, 'Lakshu')
   on conflict (id) do nothing;
   ```
   No actual medicine data, notification tokens or other profile is seeded. Notifications and lock-screen names default OFF. Only authorized account holders can read their own profile and use RPCs.
4. Restart the local dev server if needed. The ignored .env.local sets VITE_APP_MODE=cloud. Open the root URL without simulator/preview parameters. Supply private credentials in the app's login form, not in chat. Session is remembered by Supabase Auth on the browser. Sign out is available below the schedule. In development, explicit ?simulator=1, ?demo=1 or ?preview=... still chooses isolated demo mode; those exceptions do not exist in cloud built apps.
5. From a normal network-connected terminal, run npm run supabase:check and test login, fictional add/edit/delete for daily/weekday/once, multiple times, Taken, reload, pause/resume and sign out. Test unauthorized users do not receive a schedule. Do not enter real medicine data or rely on reminders before closed-app notification delivery and privacy verification. Background scheduling/FCM not connected.

Cloud UI uses one-second local clock and 30-second visible-tab sync plus focus/visibility/reconnect/date changes and mutations. Private medicine data is held only in memory and is not cached in browser localStorage or the service worker; offline mutations are unavailable. Supabase's remembered session is stored in browser storage, and signing out unmounts private UI. The SQL server sets authoritative dates/times and serializes profile operations. A free project pause and network failures are visible errors, not demo fallback. Production Vercel build must use VITE_APP_MODE=cloud; a missing build mode fails closed. Local demo builds require explicit VITE_APP_MODE=demo.

## Phase 7C - Firebase web push implementation and owner activation

Public Firebase web configuration and VAPID public key are stored in the ignored .env.local, with empty example keys. Firebase SDK 13.5.1 is installed and locked. FCM uses the current Firebase Installation ID (FID) registration API, not legacy getToken. SDK docs: https://firebase.google.com/docs/cloud-messaging/web/get-started and https://firebase.google.com/docs/cloud-messaging/migrate/tokens-to-fids. Verify FCM HTTP v1 and Registration APIs are enabled in the correct Google project. No private server credential has been received or stored locally.

### Owner activation (complete in order; do not send secrets in chat)

1. In existing Supabase SQL Editor run all of `supabase/migrations/202612250003_fcm_delivery.sql` once, after both prior migrations. Verify success; do not run against unrelated projects.
2. In Google Cloud Console (same Firebase project), IAM & Admin > Service Accounts > Create service account (e.g. little-care-fcm). Give only **Firebase Cloud Messaging API Admin** (or custom role containing cloudmessaging.messages.create), not Owner or Editor. In the new account's Keys tab, Add key > Create new key > JSON. Store this JSON securely outside the repository. If organization policy prohibits keys, stop and use an authorized alternative credential setup; do not bypass the policy.
3. In Supabase Dashboard > Edge Functions > Secrets, add:
   - FIREBASE_SERVICE_ACCOUNT_JSON = full JSON from the dedicated service account, pasted privately into the secret field.
   - FIREBASE_PROJECT_ID = Firebase project ID (must match the JSON project_id and web config).
   - REMINDER_CRON_SECRET = a newly generated random 32-byte hex string. Generate in your own terminal using `node -e "console.log(require('node:crypto').randomBytes(32).toString('hex'))"`. Keep it in the secret stores only. Do not save in a tracked or frontend environment file.
   The hosted runtime provides Supabase server credentials (new secret default preferred; legacy service role fallback). Never expose those in Vercel or chat.
4. Deploy the two Edge Functions from the project root in your connected terminal. If the CLI is not installed, use its supported npx invocation. Authenticate in the official CLI workflow yourself; no personal access token in chat.
   ```sh
   npx supabase login
   npx supabase link --project-ref YOUR_EXISTING_PROJECT_REF
   npx supabase functions deploy reminder-dispatch --no-verify-jwt --use-api
   npx supabase functions deploy notification-action --no-verify-jwt --use-api
   ```
   Custom authentication is deliberate: reminder-dispatch checks the dedicated secret before any processing; notification-action checks the scoped random 30-minute token through a service-role-only RPC (no Supabase user session passed through the worker). Never deploy versions without these checks. No owner instructed to run deployment until all preconditions are ready.
5. Enable Cron/pg_cron and pg_net in Supabase Dashboard. In Vault create secrets named little_care_project_url (Supabase Project URL), little_care_cron_secret (exact same REMINDER_CRON_SECRET as Edge secrets), little_care_publishable_key (Supabase public key). Use the Vault UI; never put the values into migration files, cron command strings, chat or logs. Run `supabase/setup/enable_reminder_cron.sql` in SQL Editor. It will abort if prerequisites missing. To stop the schedule run `select cron.unschedule('little-care-reminder-dispatch');`.
6. Deploy the frontend to a stable HTTPS production origin with VITE_APP_MODE=cloud and all nine public Supabase/Firebase variables. Use the app's install and notification settings. Turn Medicine notifications on, allow device permission, Connect this device. An explicit connection designates one receiving device per profile, revoking the previous device (if any). Enable Show medicine names only with recipient consent to lock-screen disclosure. Never use real medicine or rely on reminders until fictional-schedule end-to-end acceptance passes, including closed/locked Android, initial/follow-up and Taken/Snooze, mute, re-enable, connection switch, denied permission, revocation, and timing limitations.

No actual provider changes were made by the assistant. Remote SQL, Edge function execution and FCM sends are unverified. Browser/OS delivery is best-effort; a temporary disconnect, OS restriction, paused project or provider outage may delay or miss notifications. Use another reliable reminder for important medication.


### Owner activation preflight

The owner reports putting the Firebase service-account secret into Supabase. Verify the separate FIREBASE_PROJECT_ID variable and third migration as well. The Supabase CLI is not installed in the assistant terminal; the owner must use npx from their authenticated, internet-connected project terminal to deploy both functions. Set REMINDER_CRON_SECRET before checking or activating the endpoints. After deploying both Edge Functions, run `npm run supabase:check-reminders`. It intentionally sends requests with no valid cron secret and an invalid action capability; expected statuses: reminder-dispatch 401 and notification-action 400. This tests that the two routes are reachable and reject invalid requests; it does not prove correct FCM credentials or actual delivery. Only after successful preflight, enable Cron + pg_net, store the three named values in Vault and run enable_reminder_cron.sql. Do not paste secrets in chat, SQL text, tracked files, or command history.

## Phase 7D - activate Supabase Cron and deploy the frontend

Owner reports Edge Functions deployment and prior setup done. These are owner-reported; the assistant terminal still cannot verify remote resources directly. Use the existing project and no additional paid services.

### Activate scheduler (only after both deployed endpoint probes pass)

1. Enable Supabase Cron (pg_cron) via Integrations > Cron, and pg_net via Database > Extensions. In the dashboard Vault add or update exactly three values: little_care_project_url = existing Supabase HTTPS Project URL, little_care_publishable_key = its public publishable API key, little_care_cron_secret = EXACT same privately generated REMINDER_CRON_SECRET already placed in Edge Function secrets. Do not make a second random key or expose the secret to chat, logs, Vercel or tracked SQL.
2. In the existing project's SQL Editor run all of `supabase/setup/enable_reminder_cron.sql`. It validates prerequisites and creates a single named per-minute DB job. It only invokes the dispatcher when work is due. Emergency stop: `select cron.unschedule('little-care-reminder-dispatch');`.
3. After one or two minutes, run the read-only `supabase/setup/check_reminder_cron.sql`. Expect active=true, schedule=* * * * *, and successful recent run status. This validates that the DB cron job runs, not that FCM actually accepts or displays notifications. Never share secret values or vault query rows.

### Frontend deployment using Vercel CLI

CLI deployment is the chosen initial path to avoid needing a new Git repository inside the user's existing parent repository. Git-based automation can be configured later in a dedicated private repository. In the actual project folder, from the owner's internet-connected terminal:

```sh
npx vercel login
npx vercel link
npm run vercel:env
npx vercel deploy --prod
```

Choose the personal account/Hobby, create or select the intended Little Care project, link exactly the current medicine-reminder directory, and accept Vite defaults. Do not authorize paid upgrades. The vercel:env command reads the ignored local env file, validates cloud mode, and upserts only the 10 allowlisted public Production variables (mode + two Supabase values + seven Firebase values) into the linked project. It does not print them itself or send server credentials. Deliberately choose the correct Vercel project before running this command; it updates existing values of the same names. If not using CLI, set the same allowlisted variables manually on the Vercel project Environment Variables page, then build using vercel.json.

Vercel configuration is now in vercel.json (Vite, npm ci, npm run build:vercel, dist). Cloud build guard refuses missing or demo public configuration. Noncached root worker and revalidated manifest/HTML; content-hashed assets immutable. Basic security headers deny framing, sniffing, referrer, camera/microphone/location. .vercelignore omits environment files, Supabase functions/migrations, likely private credential filenames, tests, docs, and local build/visual artifacts. Server-only secrets remain in Supabase. Never place the Firebase service-account JSON or cron secret in Vercel regardless of ignore patterns.

After deployment, use the stable production alias listed in Vercel's project Domains, not a deployment-specific protected preview URL. Run `npm run vercel:check -- https://YOUR-PRODUCTION-DOMAIN.vercel.app/` to verify public HTTPS static shell, manifest, worker cache headers and Firebase worker bundle without signing in. In Supabase Auth > URL Configuration set Site URL and allowed redirect URL to that real production HTTPS origin. Email/password auth itself does not need a magic link. No automatic sign-up. Verify Vercel's production domain is accessible without a Vercel account.

Before using actual medication: physical Android Chrome test with consent, sign in privately, add home-screen app, enable Medicine notifications and browser permission, connect this device, create a fictional reminder a few minutes ahead, close app and lock/idle phone. Test initial delivery, Take before follow-up, independent case allowing one 10-minute follow-up, snooze, pause/resume, denied permission, revocation and privacy toggle. Test scheduler/Edge logs without leaking names or credentials. No real medical dependence until these checks pass; background delivery and free-tier uptime are best-effort.

### Optional GitHub integration (owner requested)

The project is nested within another unrelated Git repository. Do not add a global safe.directory exception for the parent or stage the parent repository. In your normal terminal inside Little Care, run the prepared script with the repository URL you own:

```powershell
.\scripts\push-github.ps1 -RemoteUrl "https://github.com/YOUR-ACCOUNT/YOUR-REPO.git"
```

It starts a dedicated local main repository if needed, verifies local root and remote, stages source files only, checks staged credential patterns, displays the staged summary and prompts for PUSH before committing/pushing. No force push. If GitHub already contains commits and rejects the push, stop and reconcile the remote history without overwriting it. Keep the repository private for this personal app. After GitHub push succeeds, import or connect the same repository in Vercel and configure Production public env (npm run vercel:env after linking). Frontend build guard prevents demo deployments; server credentials remain in Supabase.

## Daily good morning greeting activation

1. Commit/push the morning-greeting frontend and backend source, wait for the production Vercel build, and reopen the installed app. Close all Little Care windows and reopen again if the updated worker is waiting. Confirm the Notifications & app settings mention the daily 8 AM greeting. The new worker recognizes a distinct, action-free greeting payload.
2. In the existing Supabase SQL Editor run `supabase/migrations/202612250004_morning_greeting.sql` (once, after migration 003). This adds private greeting delivery records and extends the existing `lc_prepare_push` due-work count. Do not rerun the older migrations or enable public table access.
3. From the owner's linked project terminal deploy only the updated dispatcher: `npx supabase functions deploy reminder-dispatch --no-verify-jwt --use-api`. The other Edge function and all existing secrets stay unchanged. Verify endpoint rejection using `npm run supabase:check-reminders` if desired; this is not a real delivery test.
4. Run `supabase/setup/check_morning_greeting.sql` in SQL Editor. All five timing tests should be true, exactly one matching Lakshu profile should exist, and ready_profiles should be 1 when notifications are enabled and her phone is connected. No private credential/token/medicine data is exposed; a zero ready count means check the provisioned display name, notification switch and connected device. Verify active per-minute Cron with `supabase/setup/check_reminder_cron.sql`; if not activated, follow Phase 7D activation steps. No additional cron job is needed.
5. With Lakshu's device connected, notifications on and the updated app installed, check the next morning at 08:00 IST while closed/locked. Expected title: Good morning, Lakshu (sun emoji), with an affectionate wake-up message. The delivery record can be inspected using the read-only check script after 08:05. One greeting attempt per calendar day inside the five-minute dispatch window; no medicine records, progress, follow-ups or snoozes are affected. Actual phone delivery remains best-effort.
