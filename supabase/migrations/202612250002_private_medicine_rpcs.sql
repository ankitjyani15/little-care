-- Phase 7B: authenticated, server-clock-driven medicine operations.
-- Apply AFTER 202612250001_private_database_foundation.sql.
-- All mutations run in a transaction, serialized by the owner's profile row.
-- No public registration, background dispatcher or FCM credentials yet.
begin;

create schema little_care_private;
revoke all on schema little_care_private from public, anon, authenticated;

create table little_care_private.save_requests (
  profile_id uuid not null references public.profiles(id) on delete cascade,
  request_id uuid not null,
  payload_hash bytea not null,
  created_at timestamptz not null default now(),
  primary key (profile_id, request_id)
);
revoke all on little_care_private.save_requests from public, anon, authenticated;
alter table little_care_private.save_requests enable row level security;

create function little_care_private.lock_profile() returns uuid
language plpgsql set search_path = '' as $$
declare owner_id uuid := auth.uid();
begin
  if owner_id is null then raise exception 'Sign in required.' using errcode = '42501'; end if;
  perform 1 from public.profiles p where p.id = owner_id for update;
  if not found then raise exception 'This account has not been granted access.' using errcode = '42501'; end if;
  return owner_id;
end;
$$;

-- Materialize today/tomorrow in IST. Historical and completed instances are
-- immutable. Call from trusted server scheduler too, under the same profile lock.
create function little_care_private.refresh_window(owner_id uuid, at_time timestamptz) returns void
language plpgsql set search_path = '' as $$
declare today date := (at_time at time zone 'Asia/Kolkata')::date;
begin
  insert into public.medicine_occurrences (profile_id, medicine_id, schedule_id, medicine_name, scheduled_at)
  select owner_id, m.id, s.id, m.name, ((d.day + s.reminder_time) at time zone s.timezone)
  from public.medicines m
  join public.medicine_schedules s on s.profile_id = m.profile_id and s.medicine_id = m.id
  cross join (values (today), (today + 1)) as d(day)
  where m.profile_id = owner_id and m.is_active and s.is_active
    and d.day >= m.start_date and (m.end_date is null or d.day <= m.end_date)
    and d.day >= s.effective_from and (s.effective_until is null or d.day <= s.effective_until)
    and (s.effective_from_at is null or ((d.day + s.reminder_time) at time zone s.timezone) >= s.effective_from_at)
    and (s.recurrence_type = 'daily'
      or (s.recurrence_type = 'weekdays' and extract(isodow from d.day)::smallint = any(s.selected_days))
      or (s.recurrence_type = 'once' and d.day = s.scheduled_date))
  on conflict do nothing;

  -- Cancel everything that can no longer be sent. Dispatch is not implemented.
  update public.reminder_jobs j set status = 'canceled', claimed_at = null, lease_expires_at = null
  from public.medicine_occurrences o, public.medicine_schedules s, public.medicines m, public.profiles p
  where j.profile_id = owner_id and o.profile_id = owner_id and o.id = j.occurrence_id
    and s.id = o.schedule_id and m.id = o.medicine_id and p.id = owner_id
    and j.status in ('pending','processing')
    and (o.taken_at is not null or o.canceled_at is not null or not s.is_active or not m.is_active
      or (not p.notifications_enabled and (j.reminder_type = 'snooze' or o.scheduled_at <= at_time))
      or (j.status = 'pending' and j.scheduled_at <= at_time - interval '10 minutes'));

  insert into public.reminder_jobs (profile_id, occurrence_id, reminder_type, scheduled_at, status)
  select owner_id, o.id, k.kind, o.scheduled_at + k.delay,
    case when (not p.notifications_enabled and o.scheduled_at <= at_time)
        or o.scheduled_at <= at_time - interval '10 minutes'
      then 'canceled' else 'pending' end
  from public.medicine_occurrences o
  join public.medicine_schedules s on s.id = o.schedule_id
  join public.medicines m on m.id = o.medicine_id
  join public.profiles p on p.id = o.profile_id
  cross join (values ('initial', interval '0 minutes'), ('follow-up', interval '10 minutes')) k(kind, delay)
  where o.profile_id = owner_id and o.taken_at is null and o.canceled_at is null
    and m.is_active and s.is_active
    and o.scheduled_at >= (today::timestamp at time zone 'Asia/Kolkata')
    and o.scheduled_at < ((today + 2)::timestamp at time zone 'Asia/Kolkata')
  on conflict do nothing;

  -- Do not retain a follow-up if its initial reminder expired or was canceled.
  update public.reminder_jobs f set status = 'canceled'
  from public.reminder_jobs i
  where f.profile_id = owner_id and i.profile_id = owner_id
    and f.occurrence_id = i.occurrence_id and f.reminder_type = 'follow-up'
    and i.reminder_type = 'initial' and i.status in ('canceled','failed') and f.status = 'pending';
end;
$$;

-- Read one consistent, bounded snapshot; jobs and private credentials never leave the server.
create function little_care_private.snapshot(owner_id uuid, at_time timestamptz) returns jsonb
language sql set search_path = '' as $$
  select jsonb_build_object(
    'notificationsEnabled', p.notifications_enabled,
    'medicines', coalesce((select jsonb_agg(to_jsonb(m)) from public.medicines m
      where m.profile_id = owner_id and m.is_active), '[]'::jsonb),
    'schedules', coalesce((select jsonb_agg(to_jsonb(s)) from public.medicine_schedules s
      where s.profile_id = owner_id and s.is_active), '[]'::jsonb),
    'occurrences', coalesce((select jsonb_agg(to_jsonb(o) order by o.scheduled_at) from public.medicine_occurrences o
      where o.profile_id = owner_id and o.canceled_at is null
        and o.scheduled_at >= (((at_time at time zone 'Asia/Kolkata')::date)::timestamp at time zone 'Asia/Kolkata')
        and o.scheduled_at < ((((at_time at time zone 'Asia/Kolkata')::date) + 2)::timestamp at time zone 'Asia/Kolkata')), '[]'::jsonb)
  ) from public.profiles p where p.id = owner_id;
$$;

create function public.lc_load() returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
  at_time timestamptz := clock_timestamp();
begin
  perform little_care_private.refresh_window(owner_id, at_time);
  return little_care_private.snapshot(owner_id, at_time);
end;
$$;

create function public.lc_save(p_request_id uuid, p_edit_id uuid, p_name text, p_times text[],
  p_recurrence text, p_days smallint[], p_date date) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
  at_time timestamptz := clock_timestamp();
  today date := (at_time at time zone 'Asia/Kolkata')::date;
  medicine_id_value uuid;
  payload_value jsonb := jsonb_build_object('editId', p_edit_id, 'name', p_name, 'times', p_times,
    'recurrence', p_recurrence, 'days', p_days, 'date', p_date);
  payload_hash_value bytea := sha256(convert_to(payload_value::text, 'UTF8'));
  prior_hash bytea;
begin
  if p_request_id is null then raise exception 'Invalid request.'; end if;
  select r.payload_hash into prior_hash from little_care_private.save_requests r
    where r.profile_id = owner_id and r.request_id = p_request_id;
  if found then
    if prior_hash <> payload_hash_value then raise exception 'Request ID already used.'; end if;
    perform little_care_private.refresh_window(owner_id, at_time);
    return little_care_private.snapshot(owner_id, at_time);
  end if;
  if p_name is null or length(btrim(p_name)) not between 1 and 100
    or p_times is null or cardinality(p_times) not between 1 and 12
    or exists (select 1 from unnest(p_times) t(value) where t.value is null or t.value !~ '^([01][0-9]|2[0-3]):[0-5][0-9]$')
    or (select count(distinct t.value) from unnest(p_times) t(value)) <> cardinality(p_times)
    then raise exception 'Invalid medicine name or reminder times.'; end if;
  if p_recurrence is null or p_recurrence not in ('daily','weekdays','once') or p_days is null
    or (p_recurrence = 'weekdays' and (cardinality(p_days) not between 1 and 7
      or not (p_days <@ array[1,2,3,4,5,6,7]::smallint[])
      or (select count(distinct d.value) from unnest(p_days) d(value)) <> cardinality(p_days)))
    or (p_recurrence <> 'weekdays' and cardinality(p_days) <> 0)
    or (p_recurrence = 'once' and (p_date is null or p_date < today))
    or (p_recurrence <> 'once' and p_date is not null)
    then raise exception 'Invalid recurrence.'; end if;

  perform little_care_private.refresh_window(owner_id, at_time);
  if p_edit_id is null then
    insert into public.medicines (profile_id, name, start_date)
    values (owner_id, btrim(p_name), today) returning id into medicine_id_value;
  else
    update public.medicines m set name = btrim(p_name), updated_at = at_time
      where m.profile_id = owner_id and m.id = p_edit_id and m.is_active returning m.id into medicine_id_value;
    if not found then raise exception 'Medicine not found.'; end if;
    update public.medicine_schedules s set is_active = false, effective_until = today
      where s.profile_id = owner_id and s.medicine_id = medicine_id_value and s.is_active;
    update public.medicine_occurrences o set canceled_at = at_time, updated_at = at_time
      where o.profile_id = owner_id and o.medicine_id = medicine_id_value and o.taken_at is null
      and o.canceled_at is null and o.scheduled_at >= at_time;
  end if;
  insert into public.medicine_schedules (profile_id, medicine_id, reminder_time, recurrence_type, selected_days,
    scheduled_date, effective_from, effective_from_at)
  select owner_id, medicine_id_value, t.value::time, p_recurrence, p_days, p_date, today,
    case when p_edit_id is null then null else at_time end
    from unnest(p_times) t(value);
  insert into little_care_private.save_requests (profile_id, request_id, payload_hash) values (owner_id, p_request_id, payload_hash_value);
  perform little_care_private.refresh_window(owner_id, at_time);
  return little_care_private.snapshot(owner_id, at_time);
end;
$$;

create function public.lc_remove(p_medicine_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
  at_time timestamptz := clock_timestamp();
  today date := (at_time at time zone 'Asia/Kolkata')::date;
begin
  perform little_care_private.refresh_window(owner_id, at_time);
  update public.medicines m set is_active = false, end_date = today, updated_at = at_time
    where m.profile_id = owner_id and m.id = p_medicine_id and m.is_active;
  if not found and not exists (select 1 from public.medicines m where m.profile_id = owner_id and m.id = p_medicine_id)
    then raise exception 'Medicine not found.'; end if;
  update public.medicine_schedules s set is_active = false, effective_until = today
    where s.profile_id = owner_id and s.medicine_id = p_medicine_id and s.is_active;
  update public.medicine_occurrences o set canceled_at = at_time, updated_at = at_time
    where o.profile_id = owner_id and o.medicine_id = p_medicine_id and o.taken_at is null
      and o.canceled_at is null and o.scheduled_at >= (today::timestamp at time zone 'Asia/Kolkata');
  perform little_care_private.refresh_window(owner_id, at_time);
  return little_care_private.snapshot(owner_id, at_time);
end;
$$;

create function public.lc_take(p_occurrence_id uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
  at_time timestamptz := clock_timestamp();
begin
  update public.medicine_occurrences o set taken_at = at_time, updated_at = at_time
    where o.profile_id = owner_id and o.id = p_occurrence_id and o.canceled_at is null
      and o.taken_at is null and o.scheduled_at <= at_time;
  if not found and not exists (select 1 from public.medicine_occurrences o
      where o.profile_id = owner_id and o.id = p_occurrence_id and o.taken_at is not null)
    then raise exception 'This occurrence is not available to mark as taken.'; end if;
  perform little_care_private.refresh_window(owner_id, at_time);
  return little_care_private.snapshot(owner_id, at_time);
end;
$$;

create function public.lc_set_notifications(p_enabled boolean) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
  at_time timestamptz := clock_timestamp();
begin
  if p_enabled is null then raise exception 'Invalid preference.'; end if;
  -- Reconcile elapsed jobs under the previous preference before enabling.
  perform little_care_private.refresh_window(owner_id, at_time);
  update public.profiles p set notifications_enabled = p_enabled, updated_at = at_time where p.id = owner_id;
  if not p_enabled then
    update public.reminder_jobs j set status = 'canceled', claimed_at = null, lease_expires_at = null
    from public.medicine_occurrences o
    where j.profile_id = owner_id and o.profile_id = owner_id and j.occurrence_id = o.id
      and j.status in ('pending','processing') and (o.scheduled_at <= at_time or j.reminder_type = 'snooze');
  end if;
  perform little_care_private.refresh_window(owner_id, at_time);
  return little_care_private.snapshot(owner_id, at_time);
end;
$$;

revoke execute on all functions in schema little_care_private from public, anon, authenticated;
revoke all on function public.lc_load(), public.lc_save(uuid, uuid, text, text[], text, smallint[], date),
  public.lc_remove(uuid), public.lc_take(uuid), public.lc_set_notifications(boolean) from public, anon, authenticated;
grant execute on function public.lc_load(), public.lc_save(uuid, uuid, text, text[], text, smallint[], date),
  public.lc_remove(uuid), public.lc_take(uuid), public.lc_set_notifications(boolean) to authenticated;

commit;

