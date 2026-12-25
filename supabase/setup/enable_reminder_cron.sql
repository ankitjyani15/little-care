-- Run ONLY after migration 202612250003 and Edge Function deployment/secrets.
-- In Supabase Vault, create the named secrets before running:
-- little_care_project_url (HTTPS project URL)
-- little_care_cron_secret (same random secret as REMINDER_CRON_SECRET in Edge secrets)
-- little_care_publishable_key (public project key; not a server secret)
-- Enable pg_cron (Cron) and pg_net (database HTTP) in the Dashboard if not already enabled.
-- This script schedules one per-minute database check; calls the Edge Function only when due.
begin;

do $$
begin
  if not exists(select 1 from pg_extension where extname='pg_cron')
    or not exists(select 1 from pg_extension where extname='pg_net') then
    raise exception 'Enable pg_cron and pg_net first.';
  end if;
  if not exists(select 1 from vault.decrypted_secrets where name='little_care_project_url'
       and decrypted_secret ~ '^https://[a-z0-9]+\.supabase\.co$')
     or not exists(select 1 from vault.decrypted_secrets where name='little_care_cron_secret'
       and length(decrypted_secret)>=32)
     or not exists(select 1 from vault.decrypted_secrets where name='little_care_publishable_key'
       and decrypted_secret like 'sb_publishable_%') then
    raise exception 'Create the three Vault values documented above before enabling the scheduler.';
  end if;
end;
$$;

create or replace function little_care_private.run_reminder_cron() returns void
language plpgsql security definer set search_path='' as $$
declare due_count integer;
  project_url text; cron_secret text; public_key text;
begin
  due_count:=public.lc_prepare_push();
  if due_count<=0 then return; end if;
  select decrypted_secret into project_url from vault.decrypted_secrets where name='little_care_project_url' limit 1;
  select decrypted_secret into cron_secret from vault.decrypted_secrets where name='little_care_cron_secret' limit 1;
  select decrypted_secret into public_key from vault.decrypted_secrets where name='little_care_publishable_key' limit 1;
  if project_url is null or cron_secret is null or length(cron_secret)<32 or public_key is null then
    raise exception 'Reminder scheduler configuration missing.';
  end if;
  perform net.http_post(url:=project_url||'/functions/v1/reminder-dispatch',
    headers:=jsonb_build_object('Content-Type','application/json','apikey',public_key,'x-reminder-cron-secret',cron_secret),
    body:='{}'::jsonb,timeout_milliseconds:=55000);
end;
$$;
revoke execute on function little_care_private.run_reminder_cron() from public,anon,authenticated;
-- Named schedule replaces the existing named job when rerun by the same owner.
select cron.schedule('little-care-reminder-dispatch','* * * * *','select little_care_private.run_reminder_cron();');
commit;

-- To stop scheduling in an emergency:
-- select cron.unschedule('little-care-reminder-dispatch');
