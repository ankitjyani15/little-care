export const REMINDER_TAG_PREFIX='little-care-reminder-';
export const GREETING_TAG_PREFIX='little-care-greeting-';
interface PushBase { jobId:string; title:string; body:string; expiresAt:string }
export type PushPayload = (PushBase & {kind:'initial'|'follow-up'|'snooze';token:string}) | (PushBase & {kind:'morning-greeting'});
export const isLittleCarePushTag=(tag:string)=>tag.startsWith(REMINDER_TAG_PREFIX)||tag.startsWith(GREETING_TAG_PREFIX);
export function parsePushData(value:unknown, now=Date.now()): PushPayload|null {
  if (!value || typeof value!=='object') return null;
  const d=value as Record<string,unknown>;
  if(d.app!=='little-care'||d.version!=='1'||typeof d.job_id!=='string'|| !/^[a-f0-9-]{36}$/.test(d.job_id)
    || typeof d.title!=='string'||!d.title.length||d.title.length>80
    || typeof d.body!=='string'||!d.body.length||d.body.length>250
    || typeof d.expires_at!=='string'|| !Number.isFinite(Date.parse(d.expires_at))
    || Date.parse(d.expires_at)<=now || Date.parse(d.expires_at)>now+31*60_000) return null;
  const base={jobId:d.job_id,title:d.title,body:d.body,expiresAt:d.expires_at};
  if(d.kind==='morning-greeting') {
    if('action_token' in d || Date.parse(d.expires_at)>now+5*60_000) return null;
    return {...base,kind:d.kind};
  }
  if((d.kind!=='initial'&&d.kind!=='follow-up'&&d.kind!=='snooze')||typeof d.action_token!=='string'||!/^[a-f0-9]{64}$/.test(d.action_token)) return null;
  return {...base,kind:d.kind,token:d.action_token};
}
export function notificationOptions(payload:PushPayload) {
  const base={
    body:payload.body, icon:'/icons/icon-192.png', badge:'/icons/badge-96.png',
    renotify:false,
  };
  if(payload.kind==='morning-greeting') return {...base,tag:GREETING_TAG_PREFIX+payload.jobId,
    data:{expiresAt:payload.expiresAt},actions:[]};
  return {
    ...base,tag:REMINDER_TAG_PREFIX+payload.jobId,
    data:{ token:payload.token, expiresAt:payload.expiresAt },
    actions:[{action:'taken',title:'Mark as taken'},{action:'snooze',title:'Remind in 10 min'}],
  };
}
