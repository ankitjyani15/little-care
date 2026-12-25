-- Read-only verification after morning-greeting migration. No pushes, tokens,
-- email addresses, profile IDs, private keys or medicine data are returned.
select
  little_care_private.morning_greeting_day('2026-12-25 02:29:59+00'::timestamptz) is null as before_8am_excluded,
  little_care_private.morning_greeting_day('2026-12-25 02:30:00+00'::timestamptz) = date '2026-12-25' as at_8am_included,
  little_care_private.morning_greeting_day('2026-12-25 02:34:59+00'::timestamptz) = date '2026-12-25' as grace_window_included,
  little_care_private.morning_greeting_day('2026-12-25 02:35:00+00'::timestamptz) is null as late_greeting_excluded,
  little_care_private.morning_greeting_day('2026-12-26 02:30:00+00'::timestamptz) = date '2026-12-26' as next_day_included;

select count(*)::integer as matching_lakshu_profiles,
  count(*) filter (where p.notifications_enabled) as notifications_enabled_profiles,
  count(*) filter (where p.notifications_enabled and exists(select 1 from little_care_private.push_devices d where d.profile_id=p.id and d.active)) as ready_profiles
from public.profiles p where lower(btrim(p.display_name))='lakshu';

select g.greeting_date, g.status, g.created_at, g.finished_at
from little_care_private.morning_greetings g
order by g.greeting_date desc limit 7;
