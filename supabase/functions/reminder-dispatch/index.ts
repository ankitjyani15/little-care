import { equalSecret, json, requiredEnv, rpc } from '../_shared/runtime.ts';
import { fcmCredential, sendPush } from '../_shared/fcm.ts';
import { morningGreetingData } from '../_shared/morning-greeting.ts';

type Claim = { deliveryId: string; jobId: string; fid: string; kind: 'initial'|'follow-up'|'snooze'; actionToken: string; expiresAt: string };
function validClaim(value: unknown): value is Claim {
  if (!value || typeof value!=='object') return false;
  const c = value as Partial<Claim>;
  return typeof c.deliveryId==='string' && typeof c.jobId==='string' && typeof c.fid==='string' && /^[A-Za-z0-9_-]{22}$/.test(c.fid)
    && (c.kind==='initial'||c.kind==='follow-up'||c.kind==='snooze') && typeof c.actionToken==='string' && /^[a-f0-9]{64}$/.test(c.actionToken)
    && typeof c.expiresAt==='string' && Number.isFinite(Date.parse(c.expiresAt));
}
function copy(kind: Claim['kind'], name: string|null) {
  if (kind==='initial') return {title:'Lakshu ❤️', body:name ? `It's time to take your ${name}.` : "It's time for your medicine. Open Little Care."};
  if (kind==='follow-up') return {title:'Ladduu ❤️',body:name ? `Please ${name} lelo na. Apna khayal rakha kro ❤️` : 'Please apni medicine lelo na. Apna khayal rakha kro ❤️'};
  return {title:'Laado ❤️',body:name ? `Ek chotu sa reminder for your ${name}.` : 'Ek chotu sa medicine reminder. Apna khayal rakho ❤️'};
}

Deno.serve(async request=>{
  if (request.method!=='POST') return json({error:'Method not allowed'},405);
  try {
    const secret=requiredEnv('REMINDER_CRON_SECRET');
    if (secret.length<32 || !equalSecret(request.headers.get('x-reminder-cron-secret')??'',secret)) return json({error:'Unauthorized'},401);
    // Obtain sending credentials before claiming anything. Missing credentials won't consume jobs.
    const credential=await fcmCredential();
    await rpc('lc_prepare_push');
    let accepted=0, processed=0;
    const started=Date.now();
    while(processed<20 && Date.now()-started<45_000) {
      const candidate=await rpc('lc_claim_push');
      if (candidate===null) break;
      if (!validClaim(candidate)) throw new Error('Unexpected claim.');
      processed++;
      const authorization=await rpc('lc_authorize_push',{p_delivery_id:candidate.deliveryId}) as {allowed?:boolean;medicineName?:unknown}|null;
      if (!authorization?.allowed) continue;
      const name=typeof authorization.medicineName==='string' ? authorization.medicineName : null;
      const text=copy(candidate.kind,name);
      const outcome=await sendPush(credential,candidate.fid,{
        app:'little-care',version:'1',job_id:candidate.jobId,kind:candidate.kind,title:text.title,body:text.body,
        action_token:candidate.actionToken,expires_at:candidate.expiresAt,
      });
      await rpc('lc_finish_push',{p_delivery_id:candidate.deliveryId,p_outcome:outcome.outcome,p_retry_seconds:outcome.retrySeconds??60});
      if(outcome.outcome==='accepted') accepted++;
    }
    // Greetings are independent of medicine jobs. Existing medicine delivery
    // takes priority, and the same cron invokes this even with no medicine due.
    let greetingsProcessed=0, greetingsAccepted=0;
    while(greetingsProcessed<10 && Date.now()-started<45_000) {
      const candidate=await rpc('lc_claim_morning_greeting');
      if(candidate===null) break;
      const greetingId=(candidate as {greetingId?:unknown}).greetingId;
      if(typeof greetingId!=='string'||!/^[a-f0-9-]{36}$/.test(greetingId)) throw new Error('Unexpected greeting claim.');
      greetingsProcessed++;
      const authorization=await rpc('lc_authorize_morning_greeting',{p_greeting_id:greetingId}) as {fid?:unknown;expiresAt?:unknown}|null;
      if(!authorization) continue;
      const data=typeof authorization.expiresAt==='string'?morningGreetingData(greetingId,authorization.expiresAt):null;
      if(!data||typeof authorization.fid!=='string'||!/^[A-Za-z0-9_-]{22}$/.test(authorization.fid)) {
        await rpc('lc_finish_morning_greeting',{p_greeting_id:greetingId,p_outcome:'rejected'});
        continue;
      }
      const outcome=await sendPush(credential,authorization.fid,data);
      await rpc('lc_finish_morning_greeting',{p_greeting_id:greetingId,p_outcome:outcome.outcome});
      if(outcome.outcome==='accepted') greetingsAccepted++;
    }
    return json({processed,accepted,greetingsProcessed,greetingsAccepted});
  } catch { return json({error:'Reminder dispatch unavailable'},503); }
});
