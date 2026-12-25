-- Little Care Phase 7A: private database foundation.
-- Run once in the new Supabase project's SQL Editor after reviewing.
-- No sample rows or automatic profile/sign-up provisioning. No client mutations.
-- Later reviewed transactional RPCs will implement schedule edits, occurrences,
-- completion, mute/resume and scheduling. Do not enable direct client writes.
begin;

create table public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  display_name text not null check (length(btrim(display_name)) between 1 and 80),
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  notifications_enabled boolean not null default false,
  notification_names_enabled boolean not null default false,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create table public.medicines (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  name text not null check (length(btrim(name)) between 1 and 120),
  is_active boolean not null default true,
  start_date date not null,
  end_date date,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  constraint medicine_date_range check (end_date is null or end_date >= start_date),
  unique (profile_id, id)
);

create table public.medicine_schedules (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  medicine_id uuid not null,
  reminder_time time without time zone not null check (
    extract(second from reminder_time) = 0 and reminder_time < time '24:00'
  ),
  recurrence_type text not null check (recurrence_type in ('daily', 'weekdays', 'once')),
  selected_days smallint[] not null default '{}'::smallint[],
  scheduled_date date,
  timezone text not null default 'Asia/Kolkata' check (timezone = 'Asia/Kolkata'),
  is_active boolean not null default true,
  effective_from date not null,
  effective_from_at timestamptz,
  effective_until date,
  created_at timestamptz not null default now(),
  foreign key (profile_id, medicine_id) references public.medicines(profile_id, id) on delete cascade,
  unique (profile_id, medicine_id, id),
  constraint schedule_date_range check (effective_until is null or effective_until >= effective_from),
  constraint schedule_recurrence check (
    (recurrence_type = 'daily' and cardinality(selected_days) = 0 and scheduled_date is null)
    or (recurrence_type = 'weekdays' and cardinality(selected_days) between 1 and 7
      and selected_days <@ array[1,2,3,4,5,6,7]::smallint[]
      and array_position(selected_days, null) is null and scheduled_date is null)
    or (recurrence_type = 'once' and cardinality(selected_days) = 0
      and scheduled_date is not null and scheduled_date >= effective_from)
  )
);
create index medicine_schedules_owner_idx on public.medicine_schedules (profile_id, medicine_id);

create table public.medicine_occurrences (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  medicine_id uuid not null,
  schedule_id uuid not null,
  medicine_name text not null check (length(btrim(medicine_name)) between 1 and 120),
  scheduled_at timestamptz not null,
  taken_at timestamptz,
  canceled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  foreign key (profile_id, medicine_id, schedule_id)
    references public.medicine_schedules(profile_id, medicine_id, id) on delete cascade,
  unique (profile_id, id),
  unique (schedule_id, scheduled_at),
  constraint occurrence_not_taken_and_canceled check (taken_at is null or canceled_at is null)
);
create index occurrences_owner_time_idx on public.medicine_occurrences (profile_id, scheduled_at);
-- A revised schedule must not recreate an uncanceled (including taken) occurrence.
create unique index occurrences_active_medicine_time_idx
  on public.medicine_occurrences (medicine_id, scheduled_at) where canceled_at is null;

create table public.reminder_jobs (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  occurrence_id uuid not null,
  reminder_type text not null check (reminder_type in ('initial', 'follow-up', 'snooze')),
  scheduled_at timestamptz not null,
  status text not null default 'pending' check (status in ('pending', 'processing', 'sent', 'canceled', 'failed')),
  attempt_count integer not null default 0 check (attempt_count >= 0),
  claimed_at timestamptz,
  lease_expires_at timestamptz,
  sent_at timestamptz,
  created_at timestamptz not null default now(),
  foreign key (profile_id, occurrence_id) references public.medicine_occurrences(profile_id, id) on delete cascade,
  constraint job_lease_range check (lease_expires_at is null or claimed_at is not null and lease_expires_at > claimed_at),
  constraint job_sent_time check (status <> 'sent' or sent_at is not null)
);
create unique index reminder_unique_initial_followup_idx on public.reminder_jobs (occurrence_id, reminder_type)
  where reminder_type in ('initial', 'follow-up');
create unique index reminder_unique_active_time_idx on public.reminder_jobs (occurrence_id, scheduled_at)
  where status in ('pending', 'processing');
create index reminder_due_idx on public.reminder_jobs (scheduled_at) where status = 'pending';
create index reminder_owner_occurrence_idx on public.reminder_jobs (profile_id, occurrence_id);
create index reminder_lease_idx on public.reminder_jobs (lease_expires_at) where status = 'processing';

-- Supabase default table privileges may vary. Explicitly remove the public and
-- API-client grants before granting authenticated users read-only own-row access.
revoke all on public.profiles, public.medicines, public.medicine_schedules,
  public.medicine_occurrences, public.reminder_jobs from public, anon, authenticated;
grant select on public.profiles, public.medicines, public.medicine_schedules,
  public.medicine_occurrences to authenticated;
grant all on public.profiles, public.medicines, public.medicine_schedules,
  public.medicine_occurrences, public.reminder_jobs to service_role;

alter table public.profiles enable row level security;
alter table public.medicines enable row level security;
alter table public.medicine_schedules enable row level security;
alter table public.medicine_occurrences enable row level security;
alter table public.reminder_jobs enable row level security;

create policy profiles_read_own on public.profiles for select to authenticated
  using (id = (select auth.uid()));
create policy medicines_read_own on public.medicines for select to authenticated
  using (profile_id = (select auth.uid()));
create policy schedules_read_own on public.medicine_schedules for select to authenticated
  using (profile_id = (select auth.uid()));
create policy occurrences_read_own on public.medicine_occurrences for select to authenticated
  using (profile_id = (select auth.uid()));
-- No client policy on reminder_jobs. Server-owned only.
-- No INSERT/UPDATE/DELETE policies or grants on these tables for clients.

commit;
