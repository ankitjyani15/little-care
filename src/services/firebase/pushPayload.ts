export const REMINDER_TAG_PREFIX='little-care-reminder-';
export interface PushPayload { jobId:string; kind:'initial'|'follow-up'|'snooze'; title:string; body:string; token:string; expiresAt:string }
export function parsePushData(value:unknown, now=Date.now()): PushPayload|null {
  if (!value || typeof value!=='object') return null;
  const d=value as Record<string,unknown>;
  if(d.app!=='little-care'||d.version!=='1'||typeof d.job_id!=='string'|| !/^[a-f0-9-]{36}$/.test(d.job_id)
    || (d.kind!=='initial'&&d.kind!=='follow-up'&&d.kind!=='snooze')
    || typeof d.title!=='string'||!d.title.length||d.title.length>80
    || typeof d.body!=='string'||!d.body.length||d.body.length>250
    || typeof d.action_token!=='string'|| !/^[a-f0-9]{64}$/.test(d.action_token)
    || typeof d.expires_at!=='string'|| !Number.isFinite(Date.parse(d.expires_at))
    || Date.parse(d.expires_at)<=now || Date.parse(d.expires_at)>now+31*60_000) return null;
  return {jobId:d.job_id,kind:d.kind,title:d.title,body:d.body,token:d.action_token,expiresAt:d.expires_at};
}
export function notificationOptions(payload:PushPayload) {
  return {
    body:payload.body, icon:'/icons/icon-192.png', badge:'/icons/badge-96.png',
    tag:REMINDER_TAG_PREFIX+payload.jobId, renotify:false,
    data:{ token:payload.token, expiresAt:payload.expiresAt },
    actions:[{action:'taken',title:'Mark as taken'},{action:'snooze',title:'Remind in 10 min'}],
  };
}
