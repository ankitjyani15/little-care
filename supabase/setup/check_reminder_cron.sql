-- Read-only. Does not expose cron commands or secret values.
select jobid, jobname, schedule, active
from cron.job where jobname='little-care-reminder-dispatch';

select r.status, r.start_time, r.end_time
from cron.job_run_details r join cron.job j on j.jobid=r.jobid
where j.jobname='little-care-reminder-dispatch'
order by r.start_time desc limit 5;
