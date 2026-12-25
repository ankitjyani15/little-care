-- Daily 8:00 AM IST greeting for Lakshu. Independent of all medication records.
-- Apply after 202612250003. The existing per-minute cron will see greeting work.
begin;

create table little_care_private.morning_greetings (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  greeting_date date not null,
  device_id uuid not null,
  registration_version uuid not null,
  status text not null default 'claimed' check (status in ('claimed','sending','accepted','failed','unknown','canceled')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  unique (profile_id,greeting_date),
  foreign key (profile_id,device_id) references little_care_private.push_devices(profile_id,id) on delete cascade
);
alter table little_care_private.morning_greetings enable row level security;
revoke all on little_care_private.morning_greetings from public,anon,authenticated;

-- Five-minute dispatch window, no replay later in the day. Only Lakshu's
-- provisioned profile is eligible, even if additional users are added later.
create function little_care_private.morning_greeting_day(at_time timestamptz) returns date
language sql stable set search_path='' as $$
  select case when (at_time at time zone 'Asia/Kolkata')::time >= time '08:00:00'
    and (at_time at time zone 'Asia/Kolkata')::time < time '08:05:00'
    then (at_time at time zone 'Asia/Kolkata')::date end;
$$;

create function little_care_private.due_morning_greetings(at_time timestamptz)
returns table (profile_id uuid, greeting_date date)
language sql stable set search_path='' as $$
  select p.id, little_care_private.morning_greeting_day(at_time)
  from public.profiles p
  where lower(btrim(p.display_name))='lakshu' and p.notifications_enabled
    and little_care_private.morning_greeting_day(at_time) is not null
    and exists(select 1 from little_care_private.push_devices d where d.profile_id=p.id and d.active)
    and not exists(select 1 from little_care_private.morning_greetings g
      where g.profile_id=p.id and g.greeting_date=(at_time at time zone 'Asia/Kolkata')::date);
$$;

create function public.lc_claim_morning_greeting() returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; day_value date; device_row little_care_private.push_devices%rowtype;
  at_time timestamptz:=clock_timestamp(); greeting_id uuid;
begin
  -- Same profile lock as notifications, medicine changes and device switching.
  select p.id into owner_id from public.profiles p
    where p.id in (select g.profile_id from little_care_private.due_morning_greetings(at_time) g)
    order by p.id limit 1 for update skip locked;
  if not found then return null; end if;
  at_time:=clock_timestamp();
  select g.greeting_date into day_value from little_care_private.due_morning_greetings(at_time) g where g.profile_id=owner_id;
  if not found then return null; end if;
  select d.* into device_row from little_care_private.push_devices d where d.profile_id=owner_id and d.active;
  if not found then return null; end if;
  insert into little_care_private.morning_greetings(profile_id,greeting_date,device_id,registration_version)
    values(owner_id,day_value,device_row.id,device_row.registration_version)
    on conflict(profile_id,greeting_date) do nothing returning id into greeting_id;
  if greeting_id is null then return null; end if;
  return jsonb_build_object('greetingId',greeting_id);
end;
$$;

-- One authorization per day; no medication action token is needed or issued.
-- Recheck the device version, global consent and current morning window.
create function public.lc_authorize_morning_greeting(p_greeting_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; result jsonb; at_time timestamptz;
begin
  select g.profile_id into owner_id from little_care_private.morning_greetings g where g.id=p_greeting_id;
  if not found then return null; end if;
  perform 1 from public.profiles p where p.id=owner_id for update;
  at_time:=clock_timestamp();
  select jsonb_build_object('fid',d.fid,'expiresAt', (g.greeting_date+time '08:05:00') at time zone 'Asia/Kolkata') into result
    from little_care_private.morning_greetings g
    join public.profiles p on p.id=g.profile_id
    join little_care_private.push_devices d on d.id=g.device_id and d.registration_version=g.registration_version
    where g.id=p_greeting_id and g.status='claimed' and d.active and p.notifications_enabled and lower(btrim(p.display_name))='lakshu'
      and g.greeting_date=little_care_private.morning_greeting_day(at_time);
  update little_care_private.morning_greetings g set
    status=case when result is null then 'canceled' else 'sending' end,
    finished_at=case when result is null then at_time else null end
    where g.id=p_greeting_id and g.status='claimed';
  return result;
end;
$$;

-- At most one send attempt per local day: non-critical greeting, no retry
-- after transient or ambiguous errors. The next day's greeting is independent.
create function public.lc_finish_morning_greeting(p_greeting_id uuid,p_outcome text) returns void
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; greeting little_care_private.morning_greetings%rowtype; at_time timestamptz:=clock_timestamp();
begin
  if p_outcome is null or p_outcome not in ('accepted','unregistered','retry','rejected','unknown') then raise exception 'Invalid delivery outcome.'; end if;
  select g.profile_id into owner_id from little_care_private.morning_greetings g where g.id=p_greeting_id;
  if not found then return; end if;
  perform 1 from public.profiles p where p.id=owner_id for update;
  update little_care_private.morning_greetings g set
    status=case when p_outcome='accepted' then 'accepted' when p_outcome='unknown' then 'unknown' else 'failed' end,
    finished_at=at_time where g.id=p_greeting_id and g.status='sending' returning g.* into greeting;
  if not found then return; end if;
  if p_outcome='unregistered' then
    update little_care_private.push_devices d set active=false,registration_version=gen_random_uuid(),updated_at=at_time
      where d.id=greeting.device_id and d.registration_version=greeting.registration_version;
  end if;
end;
$$;

-- Extend the existing scheduler's due-work check without creating a second cron
-- or touching the existing medicine job/occurrence/delivery tables.
create or replace function public.lc_prepare_push() returns integer
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; at_time timestamptz:=clock_timestamp(); due_count integer;
begin
  for owner_id in select p.id from public.profiles p order by p.id for update skip locked loop
    perform little_care_private.expire_claims(owner_id, at_time);
    perform little_care_private.refresh_window(owner_id, at_time);
    update little_care_private.morning_greetings g set status='unknown',finished_at=at_time
      where g.profile_id=owner_id and g.status in ('claimed','sending') and g.created_at<=at_time-interval '2 minutes';
  end loop;
  select count(*)::integer into due_count from public.reminder_jobs j
    join public.profiles p on p.id=j.profile_id
    join little_care_private.push_devices d on d.profile_id=p.id and d.active
    where p.notifications_enabled and j.status='pending' and j.scheduled_at<=at_time
      and j.scheduled_at>at_time-interval '10 minutes' and coalesce(j.next_attempt_at,j.scheduled_at)<=at_time;
  return due_count+(select count(*)::integer from little_care_private.due_morning_greetings(at_time));
end;
$$;

revoke all on function little_care_private.morning_greeting_day(timestamptz),little_care_private.due_morning_greetings(timestamptz) from public,anon,authenticated;
revoke all on function public.lc_claim_morning_greeting(),public.lc_authorize_morning_greeting(uuid),public.lc_finish_morning_greeting(uuid,text) from public,anon,authenticated;
grant execute on function public.lc_claim_morning_greeting(),public.lc_authorize_morning_greeting(uuid),public.lc_finish_morning_greeting(uuid,text) to service_role;
revoke all on function public.lc_prepare_push() from public,anon,authenticated;
grant execute on function public.lc_prepare_push() to service_role;

commit;
