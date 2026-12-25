# Notification flow

Phase 4 implements a local simulated engine; Phase 7 implements real server dispatch. The following items describe the production target.

1. Generate each occurrence and one initial reminder at scheduled time, one automatic follow-up at +10 minutes. Use stable unique keys and atomic job claims.
2. Before each dispatch check latest completion/cancellation, active schedule and valid target. If canceled or taken, do not send. A follow-up only means not marked taken, not confirmed missed.
3. Taken resolves one occurrence, idempotently records time and cancels pending jobs. Progress updates. Handle immediate-before-dispatch races with server-side serialization and acknowledge already-in-flight pushes cannot always be recalled.
4. Snooze targets only the occurrence at now +10 minutes, does not change prescribed schedule; deduplicate when it overlaps an automatic follow-up. No indefinite automatic repeats.
5. Template wording follows project plan; separate configuration in Phase 4. Optional lock-screen privacy hides names. Notification actions where supported; otherwise open authorized app occurrence without medicine data in URL.
6. Unsupported/denied permission and offline states surfaced; expired tokens marked inactive and device allowed to re-register. Retry transient provider failures with bounded attempts, avoid duplicate dispatch on ambiguous outcomes, document delivery timing limits.

Browser timers are for demo only. Production schedules run on backend (target minute-level scheduler subject to provider verification), not on open tab. No actual push integration yet.

## Phase 4 implemented demo

- Initial: **Lakshu ❤️** — “It's time to take your {medicine}.”
- One automatic follow-up at scheduled time +10 minutes: **Ladduu 🥺❤️** — “Please {medicine} lelo na. Apna khayal rakha kro ❤️”
- Snooze replaces pending automatic follow-up with one job at request time +10 minutes. Further snoozes require explicit action on a new delivery.
- Taken records completion for one occurrence, cancels pending jobs, resolves active notifications and updates progress. Dismiss hides only the current message, not the follow-up. Edits/deletion cancel invalid jobs and resolve notifications.
- Stable job/delivery IDs and one local snapshot write support normal single-tab deduplication. Jobs at least 10 minutes late are canceled instead of replayed; follow-up requires a delivered initial. Notification actions expire after 30 minutes.
- Foreground checks every second and when focus/visibility returns; dev-only manual clock for exact boundary tests. No OS notification, WhatsApp message, backend job or background guarantee. Production authorization, race handling and retries remain deferred.

## Phase 5 browser foundation

Permission requests are explicit user gestures from App setup after the offline service worker is active. Denied permission shows site-setting instructions; unsupported/insecure contexts and worker errors are reported rather than silently pretending permission succeeded. Permission is re-read on focus/visibility and supported permission change events. The user can manually submit a generic Little Care test notification with no medicine name, via `ServiceWorkerRegistration.showNotification`. This is not an automatic reminder, a push subscription or a server send. The known test notification click uses a fixed home route; unexpected tags and all remote push payloads are ignored. Real scheduled delivery, action eligibility, signed/scoped expiring authorization, token management and lock-screen privacy remain Phase 7.

## Phase 6 pause and resume

Medicine notifications can be paused/resumed via the header bell or Install & notifications sheet. Boolean preference persists in local schema v3, independent of browser permission. While paused, active in-app messages resolve as muted; elapsed initial/follow-up jobs and pending snoozes are canceled; the schedule and manual Taken action remain available. On enable, reconcile the muted interval first so elapsed occurrence jobs cannot replay. Genuinely future initial reminders and their follow-ups remain eligible. An already-delivered reminder's later follow-up is canceled if paused, even if the app is enabled again before that follow-up. Generic OS test/permission buttons are gated off while paused; best-effort close the app's own existing test notification. Remote delivery is not connected. Phase 7 must persist and check preference on the server immediately before dispatch and apply the same no-replay policy in atomic transactions. Already in-flight OS delivery cannot always be recalled.

## Phase 7C FCM implementation (local, not activated)

- Data-only FCM HTTP v1 with Firebase Installation ID (FID), same-origin hashed SDK worker module imported synchronously into existing root service worker. Foreground uses same safe notification renderer; tags prevent duplicate visible cards, local IndexedDB flag gates display, no automatic permission prompt. Worker never loads medicine schedules or auth session, no action token in URL or logs. Scope is one connected device per profile by deliberate design, switched explicitly; signout revokes before ending session. Privacy preference controls opt-in use of medicine names on lock screen; defaults hidden. Delivered OS notifications and in-flight sends cannot always be recalled.
- Third migration owns FID/device and action/attempt ledger in private schema, profile locked writes, per-registration version, read-only status and explicit connect/revoke/lock-screen preference RPCs. Server-only prepare/claim/authorize/finish/action RPCs. Server clock determines due times; initial and follow-up jobs rely on materialized schedule and current active profile/device/occurrence. Final pre-send recheck, one follow-up only after accepted initial on the same device, snooze replaces future follow-up and manual Taken cancels pending jobs. Random action capabilities expire after 30 minutes; only hashes stored, one explicit action per capability, idempotent retry. On known provider rate-limit or service-unavailable errors bounded retry (up to 3 total, only during valid window); network timeouts/expired claims treated as unknown, not resent. FCM accepted means provider accepted the message, not proven device display.
- Cron checks every minute via database even when tabs closed; Edge invoked only with due work, authenticated by dedicated secret stored in Vault and Edge. Separate Edge function verifies action via scoped token and opens the normal authenticated app on worker failure. No claimed delivery guaranteed, no private secrets in app. No remote migration, cron, Edge deployment, provider verification or device test performed yet.
