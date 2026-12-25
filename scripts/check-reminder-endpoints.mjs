import process from 'node:process';
import { requireSupabaseConfig } from '../src/services/supabase/config.ts';

// Safe preflight: no valid cron secret or action capability is used, so this
// cannot claim a reminder, send an FCM message, or mutate a medicine.
try {
  const config = requireSupabaseConfig(process.env);
  const checks = [
    { name: 'reminder-dispatch', expected: 401, body: {} },
    { name: 'notification-action', expected: 400, body: { token: 'invalid', action: 'taken' } },
  ];
  for (const check of checks) {
    const response = await globalThis.fetch(config.url+'/functions/v1/'+check.name, {
      method:'POST',
      headers:{apikey:config.publishableKey,'Content-Type':'application/json'},
      body:JSON.stringify(check.body),
      redirect:'error',cache:'no-store',signal:globalThis.AbortSignal.timeout(15_000),
    });
    process.stdout.write(check.name+': HTTP '+response.status+' (expected '+check.expected+')\n');
    if(response.status!==check.expected) process.exitCode=1;
    await response.body?.cancel();
  }
  if(!process.exitCode) process.stdout.write('Endpoint exposure and rejection preflight passed. This does not verify the Firebase secret, valid actions, SQL, cron or device delivery.\n');
  else process.stderr.write('Check Edge Function deployment, verify_jwt settings and REMINDER_CRON_SECRET before enabling the scheduler.\n');
} catch {
  process.stderr.write('Could not reach configured Supabase endpoints. Check project status and network/DNS.\n');
  process.exitCode=1;
}

