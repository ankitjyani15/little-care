# Production database draft — not applied

Supabase PostgreSQL in Phase 7 only. Candidate schema; review with production security, transaction and scheduler details before writing migrations.

| Table | Fields and relationships |
|---|---|
| profiles | id (linked to auth identity), display_name, timezone, created_at, updated_at |
| medicines | id, profile_id FK, name, is_active, start_date, end_date nullable, created_at, updated_at |
| medicine_schedules | id, medicine_id FK, reminder_time, recurrence_type, selected_days, scheduled_date nullable, timezone, is_active, effective_from, effective_from_at nullable (revision instant), effective_until nullable, created_at |
| medicine_occurrences | id, schedule_id FK, medicine_name snapshot, scheduled_at, taken_at nullable, canceled_at nullable, created_at, updated_at |
| reminder_jobs | id, occurrence_id FK, reminder_type, scheduled_at, status, attempt_count, sent_at nullable, created_at |
| push_subscriptions | id, profile_id FK, subscription_token, is_active, created_at, updated_at |

UTC `timestamptz` for instants; `date` and `time` for local schedule inputs. Validate recurrence combinations, ISO weekday 1–7, date bounds, nonblank names. Unique (schedule_id, scheduled_at) occurrence constraint. Unique initial and follow-up jobs per occurrence, and prevent duplicate active jobs for the same occurrence/time including snooze. Index due pending jobs by scheduled_at and profile-scoped lookup paths. Soft deactivate medicines and schedule revisions; never cascade-delete completed history. Consider action tokens and pairing tables after security design.

RLS: authenticated profile owner only, ownership resolved through FK chains, no anonymous public medical access. Service-role limited to backend. Validate occurrence ownership for every action and scope/expire action tokens; revoke devices. Atomic completion cancels pending jobs. Review concurrency and retry claims to avoid duplicate dispatch. No actual migration or connection exists yet.

Phase 3 local analogue: versioned medicines, schedules and occurrences snapshot. Completed and past rows retain the medicine name snapshot and occurrence ID. Revisions use `effectiveFromAt` to avoid generating retroactive replacement occurrences; a completed occurrence at the same medicine/time is not recreated. Delete soft-deactivates and cancels untaken today/future occurrences. Phase 7 must maintain equivalent transactional semantics and unique constraints; localStorage is not a production database.

### Phase 6 preference requirement (draft only)

Phase 7 must add an authoritative notifications-enabled profile preference (or explicitly designed equivalent preference table), including update time and server-side access control. Pause updates and job cancellation/dispatch eligibility must be transactionally coordinated. Check current preference before every initial, follow-up and snooze send; skip elapsed muted occurrences and pending snoozes, resume only future reminders. Keep occurrence/taken history unchanged. Browser notification permission and token/device consent remain separate, and user muting one local preview is not currently synchronized across devices. No schema migration applied yet.

## Phase 7A database foundation migration (prepared, not applied)

`supabase/migrations/202612250001_private_database_foundation.sql` creates the five core tables in one transaction. Profile ownership is enforced with composite foreign keys through medicine, schedule, occurrence and job. The authenticated client has only own-row SELECT on profile/medicine/schedule/occurrence. Anonymous access and direct client writes are revoked; reminder jobs are server-owned. Profiles require explicit provisioning by a trusted administrator; no trigger or public signup mechanism. Notification enable and name-disclosure preferences default false until consent. Timezone is constrained to Asia/Kolkata to match current calendar behavior; support for other timezones requires an intentional later migration. Device subscriptions, action tokens, transactional RPCs and scheduler are deferred to next integration steps. Database execution, role isolation and concurrency checks remain pending.

## Phase 7B - private medicine RPCs (prepared, not yet applied)

The second migration creates a non-exposed little_care_private schema with an idempotency ledger storing only a SHA-256 payload fingerprint and scoped request ID. All public RPC functions derive the profile from auth.uid(), require an existing profile, acquire a profile row lock, set an empty search_path, use qualified objects and deny anonymous execute. The server clock determines local date and completion, not user-supplied instants. lc_load materializes the two-day window, lc_save creates or revises schedules with idempotent identical retry, lc_remove soft-deactivates/cancels untaken today/future, lc_take updates the specified due occurrence and reconciles jobs, lc_set_notifications preserves mute/no-backlog behavior. Snapshots expose only active definitions, today/tomorrow uncanceled occurrences and preference. No direct job/device token read or mutation. Actual scheduler will need the same lock/eligibility semantics, cleanup policy for request IDs, materialization without a tab, bounded claim/retry/last-moment dispatch checks and device consent. No remote SQL execution validated yet.
