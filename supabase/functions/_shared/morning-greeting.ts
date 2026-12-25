/** Greeting payload never contains medicine information or action credentials. */
export const MORNING_GREETING_KIND = 'morning-greeting';
export const MORNING_GREETING_TITLE = 'Good morning, Lakshu \u2600\uFE0F';
export const MORNING_GREETING_BODY = 'Uth jao sleepyhead, ek pyaari si morning tumhara wait kar rahi hai! \u2764\uFE0F';

export function morningGreetingData(greetingId: string, expiresAt: string, now = Date.now()): Record<string,string> | null {
  if (!/^[a-f0-9-]{36}$/.test(greetingId) || !Number.isFinite(Date.parse(expiresAt))
    || Date.parse(expiresAt) <= now || Date.parse(expiresAt) > now + 5*60_000) return null;
  return { app:'little-care', version:'1', job_id:greetingId, kind:MORNING_GREETING_KIND,
    title:MORNING_GREETING_TITLE, body:MORNING_GREETING_BODY, expires_at:expiresAt };
}
