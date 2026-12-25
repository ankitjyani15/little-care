-- Phase 7C: FCM device authorization and delivery/action ledger.
-- Apply after both Phase 7A/B migrations. No cron or network calls in this file.
begin;

create table little_care_private.push_devices (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null references public.profiles(id) on delete cascade,
  device_key uuid not null,
  fid text not null check (fid ~ '^[A-Za-z0-9_-]{22}$'),
  active boolean not null default true,
  registration_version uuid not null default gen_random_uuid(),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (profile_id, device_key),
  unique (profile_id, id)
);
-- Little Care has a single chosen notification device per private profile.
-- Signing in to another browser does not switch it; explicit connection does.
create unique index push_one_active_profile on little_care_private.push_devices(profile_id) where active;
create unique index push_unique_active_fid on little_care_private.push_devices(fid) where active;
alter table little_care_private.push_devices enable row level security;
revoke all on little_care_private.push_devices from public, anon, authenticated;

alter table public.reminder_jobs add column next_attempt_at timestamptz;
alter table public.reminder_jobs add constraint reminder_jobs_owner_id_unique unique (profile_id, id);

create table little_care_private.push_deliveries (
  id uuid primary key default gen_random_uuid(),
  profile_id uuid not null,
  job_id uuid not null,
  device_id uuid not null,
  registration_version uuid not null,
  attempt integer not null check (attempt >= 1),
  status text not null default 'claimed' check (status in ('claimed','accepted','rejected','unknown','canceled')),
  action_hash bytea not null unique,
  action_expires_at timestamptz not null,
  action_used text check (action_used in ('taken','snooze')),
  created_at timestamptz not null default now(),
  finished_at timestamptz,
  foreign key (profile_id, job_id) references public.reminder_jobs(profile_id,id) on delete cascade,
  foreign key (profile_id, device_id) references little_care_private.push_devices(profile_id,id) on delete cascade,
  unique (job_id, attempt)
);
alter table little_care_private.push_deliveries enable row level security;
revoke all on little_care_private.push_deliveries from public, anon, authenticated;

create function public.lc_push_status(p_device_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
begin
  return jsonb_build_object('connected', exists(select 1 from little_care_private.push_devices d
      where d.profile_id=owner_id and d.device_key=p_device_key and d.active),
    'otherDevice', exists(select 1 from little_care_private.push_devices d
      where d.profile_id=owner_id and d.device_key<>p_device_key and d.active),
    'namesEnabled', (select p.notification_names_enabled from public.profiles p where p.id=owner_id));
end;
$$;

create function public.lc_register_push_device(p_device_key uuid, p_fid text, p_switch boolean default false) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
begin
  if p_device_key is null or p_fid is null or p_fid !~ '^[A-Za-z0-9_-]{22}$'
    then raise exception 'Invalid device registration.'; end if;
  if not (select p.notifications_enabled from public.profiles p where p.id=owner_id)
    then raise exception 'Enable medicine notifications first.'; end if;
  if not coalesce(p_switch,false) and exists(select 1 from little_care_private.push_devices d
      where d.profile_id=owner_id and d.device_key<>p_device_key and d.active)
    then raise exception 'Another device is connected. Explicitly switch this device.'; end if;
  update little_care_private.push_devices d set active=false, registration_version=gen_random_uuid(), updated_at=clock_timestamp()
    where d.profile_id=owner_id and d.device_key<>p_device_key and d.active;
  insert into little_care_private.push_devices as d (profile_id,device_key,fid)
    values(owner_id,p_device_key,p_fid)
    on conflict(profile_id,device_key) do update set
      registration_version=case when not d.active or d.fid<>excluded.fid then gen_random_uuid() else d.registration_version end,
      fid=excluded.fid, active=true, updated_at=clock_timestamp();
  return public.lc_push_status(p_device_key);
end;
$$;

create function public.lc_revoke_push_device(p_device_key uuid) returns jsonb
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
begin
  update little_care_private.push_devices d set active=false, registration_version=gen_random_uuid(), updated_at=clock_timestamp()
    where d.profile_id=owner_id and d.device_key=p_device_key and d.active;
  return public.lc_push_status(p_device_key);
end;
$$;

create function public.lc_set_notification_names(p_enabled boolean) returns boolean
language plpgsql security definer set search_path = '' as $$
declare owner_id uuid := little_care_private.lock_profile();
begin
  if p_enabled is null then raise exception 'Invalid privacy preference.'; end if;
  update public.profiles p set notification_names_enabled=p_enabled, updated_at=clock_timestamp() where p.id=owner_id;
  return p_enabled;
end;
$$;

-- Must always run under the profile row lock. A network timeout after FCM send
-- is ambiguous: never resend that attempt; mark it failed/unknown on lease expiry.
create function little_care_private.expire_claims(owner_id uuid, at_time timestamptz) returns void
language plpgsql set search_path='' as $$
begin
  update little_care_private.push_deliveries d set status='unknown', finished_at=at_time
    from public.reminder_jobs j where d.profile_id=owner_id and d.job_id=j.id
      and d.status='claimed' and (j.status<>'processing' or j.lease_expires_at<=at_time);
  update public.reminder_jobs j set status='failed', claimed_at=null, lease_expires_at=null
    where j.profile_id=owner_id and j.status='processing' and j.lease_expires_at<=at_time;
end;
$$;

-- Reconcile schedules even while the web app has no open tab.
create function public.lc_prepare_push() returns integer
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; at_time timestamptz := clock_timestamp(); due_count integer;
begin
  for owner_id in select p.id from public.profiles p order by p.id for update skip locked loop
    perform little_care_private.expire_claims(owner_id, at_time);
    perform little_care_private.refresh_window(owner_id, at_time);
  end loop;
  select count(*)::integer into due_count from public.reminder_jobs j
    join public.profiles p on p.id=j.profile_id
    join little_care_private.push_devices d on d.profile_id=p.id and d.active
    where p.notifications_enabled and j.status='pending' and j.scheduled_at<=at_time
      and j.scheduled_at>at_time-interval '10 minutes' and coalesce(j.next_attempt_at,j.scheduled_at)<=at_time;
  return due_count;
end;
$$;

-- Claims one eligible job per transaction, serialized with CRUD/mute/device updates.
create function public.lc_claim_push() returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; at_time timestamptz:=clock_timestamp(); job_row public.reminder_jobs%rowtype;
  device_row little_care_private.push_devices%rowtype; delivery_id uuid; action_token text;
  expiry timestamptz;
begin
  select p.id into owner_id from public.profiles p where p.notifications_enabled
    and exists(select 1 from little_care_private.push_devices d where d.profile_id=p.id and d.active)
    and exists(select 1 from public.reminder_jobs j where j.profile_id=p.id and j.status='pending'
      and j.scheduled_at<=at_time and j.scheduled_at>at_time-interval '10 minutes'
      and coalesce(j.next_attempt_at,j.scheduled_at)<=at_time)
    order by p.id limit 1 for update skip locked;
  if not found then return null; end if;
  at_time:=clock_timestamp();
  perform little_care_private.expire_claims(owner_id,at_time);
  perform little_care_private.refresh_window(owner_id,at_time);
  select d.* into device_row from little_care_private.push_devices d where d.profile_id=owner_id and d.active;
  if not found then return null; end if;
  select j.* into job_row from public.reminder_jobs j
    join public.medicine_occurrences o on o.id=j.occurrence_id
    join public.medicines m on m.id=o.medicine_id
    join public.medicine_schedules s on s.id=o.schedule_id
    where j.profile_id=owner_id and j.status='pending' and j.attempt_count<3
      and j.scheduled_at<=at_time and j.scheduled_at>at_time-interval '10 minutes'
      and coalesce(j.next_attempt_at,j.scheduled_at)<=at_time
      and o.taken_at is null and o.canceled_at is null and m.is_active and s.is_active
      and (j.reminder_type<>'follow-up' or exists(
        select 1 from public.reminder_jobs i join little_care_private.push_deliveries a on a.job_id=i.id
        where i.occurrence_id=j.occurrence_id and i.reminder_type='initial' and i.status='sent'
          and a.status='accepted' and a.device_id=device_row.id and a.registration_version=device_row.registration_version))
    order by j.scheduled_at,j.id limit 1 for update of j skip locked;
  if not found then return null; end if;
  action_token:=replace(gen_random_uuid()::text,'-','')||replace(gen_random_uuid()::text,'-','');
  expiry:=at_time+interval '30 minutes';
  update public.reminder_jobs j set status='processing', attempt_count=attempt_count+1,
    claimed_at=at_time, lease_expires_at=at_time+interval '2 minutes' where j.id=job_row.id;
  insert into little_care_private.push_deliveries(profile_id,job_id,device_id,registration_version,attempt,action_hash,action_expires_at)
    values(owner_id,job_row.id,device_row.id,device_row.registration_version,job_row.attempt_count+1,
      sha256(convert_to(action_token,'UTF8')),expiry) returning id into delivery_id;
  return jsonb_build_object('deliveryId',delivery_id,'jobId',job_row.id,'fid',device_row.fid,'kind',job_row.reminder_type,
    'actionToken',action_token,'expiresAt',expiry);
end;
$$;

-- Recheck immediately before FCM network call, including current privacy preference.
-- Return actual currently permitted name or null. Never send a name captured before
-- the user disabled lock-screen names.
create function public.lc_authorize_push(p_delivery_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; result jsonb; at_time timestamptz:=clock_timestamp();
begin
  select d.profile_id into owner_id from little_care_private.push_deliveries d where d.id=p_delivery_id;
  if not found then return null; end if;
  perform 1 from public.profiles p where p.id=owner_id for update;
  select jsonb_build_object('allowed',true,'medicineName',case when p.notification_names_enabled then o.medicine_name else null end)
    into result
    from little_care_private.push_deliveries d
    join little_care_private.push_devices v on v.id=d.device_id and v.registration_version=d.registration_version
    join public.reminder_jobs j on j.id=d.job_id join public.profiles p on p.id=d.profile_id
    join public.medicine_occurrences o on o.id=j.occurrence_id
    join public.medicine_schedules s on s.id=o.schedule_id join public.medicines m on m.id=o.medicine_id
    where d.id=p_delivery_id and d.status='claimed' and v.active and p.notifications_enabled
      and j.status='processing' and j.attempt_count=d.attempt and j.lease_expires_at>at_time and j.scheduled_at>at_time-interval '10 minutes'
      and o.taken_at is null and o.canceled_at is null and s.is_active and m.is_active;
  if result is null then
    update little_care_private.push_deliveries d set status='canceled',finished_at=at_time where d.id=p_delivery_id and d.status='claimed';
    update public.reminder_jobs j set status='canceled',claimed_at=null,lease_expires_at=null
      from little_care_private.push_deliveries d where d.id=p_delivery_id and j.id=d.job_id and j.attempt_count=d.attempt and j.status='processing';
  end if;
  return result;
end;
$$;

create function public.lc_finish_push(p_delivery_id uuid,p_outcome text,p_retry_seconds integer default 60) returns void
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; delivery little_care_private.push_deliveries%rowtype; at_time timestamptz:=clock_timestamp();
  retry_at timestamptz;
begin
  if p_outcome is null or p_outcome not in ('accepted','unregistered','retry','rejected','unknown') then raise exception 'Invalid delivery outcome.'; end if;
  select d.profile_id into owner_id from little_care_private.push_deliveries d where d.id=p_delivery_id;
  if not found then return; end if;
  perform 1 from public.profiles p where p.id=owner_id for update;
  select d.* into delivery from little_care_private.push_deliveries d where d.id=p_delivery_id and d.status='claimed' for update;
  if not found then return; end if;
  update little_care_private.push_deliveries d set finished_at=at_time,
    status=case when p_outcome='accepted' then 'accepted' when p_outcome='unknown' then 'unknown' else 'rejected' end
    where d.id=p_delivery_id;
  if p_outcome='unregistered' then
    update little_care_private.push_devices v set active=false,registration_version=gen_random_uuid(),updated_at=at_time
      where v.id=delivery.device_id and v.registration_version=delivery.registration_version;
  end if;
  retry_at:=at_time+make_interval(secs=>greatest(60,least(coalesce(p_retry_seconds,60),600)));
  update public.reminder_jobs j set
    status=case when p_outcome='accepted' then 'sent'
      when p_outcome='retry' and j.attempt_count<3 and retry_at<j.scheduled_at+interval '10 minutes' then 'pending' else 'failed' end,
    sent_at=case when p_outcome='accepted' then at_time else null end,
    next_attempt_at=case when p_outcome='retry' then retry_at else null end,
    claimed_at=null,lease_expires_at=null
    where j.id=delivery.job_id and j.attempt_count=delivery.attempt and j.status='processing';
  perform little_care_private.refresh_window(owner_id,at_time);
end;
$$;

-- Notification actions have no medicine names, account token or user IDs in URLs.
-- Only a random, scoped expiring token is presented to the server; only its hash is stored.
create function public.lc_push_action(p_token text,p_action text) returns boolean
language plpgsql security definer set search_path='' as $$
declare owner_id uuid; at_time timestamptz:=clock_timestamp(); delivery little_care_private.push_deliveries%rowtype;
  occurrence_id_value uuid;
begin
  if p_token is null or p_token !~ '^[a-f0-9]{64}$' or p_action is null or p_action not in ('taken','snooze') then return false; end if;
  select d.profile_id into owner_id from little_care_private.push_deliveries d where d.action_hash=sha256(convert_to(p_token,'UTF8'));
  if not found then return false; end if;
  perform 1 from public.profiles p where p.id=owner_id for update;
  at_time:=clock_timestamp();
  select d.* into delivery from little_care_private.push_deliveries d
    join little_care_private.push_devices v on v.id=d.device_id and v.registration_version=d.registration_version
    where d.action_hash=sha256(convert_to(p_token,'UTF8')) and d.action_expires_at>at_time
      and d.status in ('accepted','claimed') and v.active for update of d;
  if not found then return false; end if;
  if delivery.action_used is not null then return delivery.action_used=p_action; end if;
  select j.occurrence_id into occurrence_id_value from public.reminder_jobs j where j.id=delivery.job_id;
  if p_action='taken' then
    update public.medicine_occurrences o set taken_at=at_time,updated_at=at_time
      where o.id=occurrence_id_value and o.profile_id=owner_id and o.canceled_at is null
      and o.taken_at is null and o.scheduled_at<=at_time;
    if not found and not exists(select 1 from public.medicine_occurrences o where o.id=occurrence_id_value
      and o.profile_id=owner_id and o.taken_at is not null) then return false; end if;
  else
    if not exists(select 1 from public.profiles p join public.medicine_occurrences o on o.profile_id=p.id
      join public.medicines m on m.id=o.medicine_id join public.medicine_schedules s on s.id=o.schedule_id
      where p.id=owner_id and p.notifications_enabled and o.id=occurrence_id_value and o.taken_at is null
      and o.canceled_at is null and o.scheduled_at<=at_time and m.is_active and s.is_active) then return false; end if;
    update public.reminder_jobs j set status='canceled',claimed_at=null,lease_expires_at=null
      where j.occurrence_id=occurrence_id_value and j.status in ('pending','processing') and j.reminder_type in ('follow-up','snooze')
        and j.id<>delivery.job_id;
    insert into public.reminder_jobs(profile_id,occurrence_id,reminder_type,scheduled_at)
      values(owner_id,occurrence_id_value,'snooze',at_time+interval '10 minutes') on conflict do nothing;
  end if;
  update little_care_private.push_deliveries d set action_used=p_action where d.id=delivery.id;
  perform little_care_private.refresh_window(owner_id,at_time);
  return true;
end;
$$;

revoke execute on function little_care_private.expire_claims(uuid,timestamptz) from public,anon,authenticated;
revoke all on function public.lc_push_status(uuid),public.lc_register_push_device(uuid,text,boolean),
 public.lc_revoke_push_device(uuid),public.lc_set_notification_names(boolean) from public,anon,authenticated;
grant execute on function public.lc_push_status(uuid),public.lc_register_push_device(uuid,text,boolean),
 public.lc_revoke_push_device(uuid),public.lc_set_notification_names(boolean) to authenticated;
revoke all on function public.lc_prepare_push(),public.lc_claim_push(),public.lc_authorize_push(uuid),
 public.lc_finish_push(uuid,text,integer),public.lc_push_action(text,text) from public,anon,authenticated;
grant execute on function public.lc_prepare_push(),public.lc_claim_push(),public.lc_authorize_push(uuid),
 public.lc_finish_push(uuid,text,integer),public.lc_push_action(text,text) to service_role;

commit;



