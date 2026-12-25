import assert from 'node:assert/strict';
import { test } from 'node:test';
import { parsePushData, notificationOptions, REMINDER_TAG_PREFIX, GREETING_TAG_PREFIX, isLittleCarePushTag } from '../src/services/firebase/pushPayload.ts';
import { requireFirebaseConfig } from '../src/services/firebase/config.ts';
import { morningGreetingData, MORNING_GREETING_TITLE, MORNING_GREETING_BODY } from '../supabase/functions/_shared/morning-greeting.ts';

const now=Date.parse('2026-12-25T09:00:00Z');
const raw={app:'little-care',version:'1',job_id:'aaaaaaaa-aaaa-4aaa-aaaa-aaaaaaaaaaaa',kind:'initial',
  title:'Sample test',body:'Time for your medicine.',action_token:'a'.repeat(64),expires_at:new Date(now+15*60_000).toISOString()};
const env={
  VITE_FIREBASE_API_KEY:'AIzaFakePublicOnly',
  VITE_FIREBASE_AUTH_DOMAIN:'fictional-project.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID:'fictional-project',VITE_FIREBASE_STORAGE_BUCKET:'fictional-project.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID:'123456',VITE_FIREBASE_APP_ID:'1:123456:web:fake',VITE_FIREBASE_VAPID_PUBLIC_KEY:'B'.repeat(87),
};

test('public Firebase config checks matching project and sender and VAPID key',()=>{
  const result=requireFirebaseConfig(env);
  assert.equal(result.firebaseConfig.projectId,'fictional-project');
  assert.equal(result.vapidKey.length,87);
  assert.throws(()=>requireFirebaseConfig({...env,VITE_FIREBASE_AUTH_DOMAIN:'other.firebaseapp.com'}));
  assert.throws(()=>requireFirebaseConfig({...env,VITE_FIREBASE_APP_ID:'1:wrong:web:fake'}));
  assert.throws(()=>requireFirebaseConfig({...env,VITE_FIREBASE_VAPID_PUBLIC_KEY:'bad'}));
});

test('accepted FCM payload yields fixed notification tag, local icons and two scoped actions',()=>{
  const parsed=parsePushData({...raw,url:'https://untrusted.example'},now);
  assert.ok(parsed);
  const options=notificationOptions(parsed);
  assert.equal(options.tag,REMINDER_TAG_PREFIX+raw.job_id);
  assert.equal(options.icon,'/icons/icon-192.png');
  assert.deepEqual(options.actions.map(a=>a.action),['taken','snooze']);
  assert.deepEqual(options.data,{token:raw.action_token,expiresAt:raw.expires_at});
  assert.ok(!('url' in options.data));
});

test('malformed, expired or unrecognized push data never becomes a notification',()=>{
  for(const value of [null,{}, {...raw,app:'other'}, {...raw,version:'2'}, {...raw,kind:'unknown'},
    {...raw,job_id:'https://external.example'}, {...raw,action_token:'bad'},
    {...raw,expires_at:new Date(now).toISOString()}, {...raw,expires_at:new Date(now+32*60_000).toISOString()},
    {...raw,body:'a'.repeat(251)}]) assert.equal(parsePushData(value,now),null);
});

test('8 AM server greeting renders a personal notification without medication actions or credentials',()=>{
  const morning=Date.parse('2026-12-25T02:30:00Z');
  const expiry=new Date(morning+5*60_000).toISOString();
  const greeting=morningGreetingData(raw.job_id,expiry,morning);
  assert.ok(greeting);
  assert.equal(greeting.title,'Good morning, Lakshu \u2600\uFE0F');
  assert.equal(greeting.body,MORNING_GREETING_BODY);
  assert.match(greeting.body,/Uth jao/);
  assert.ok(!('action_token' in greeting));
  const parsed=parsePushData(greeting,morning);
  assert.ok(parsed);
  assert.equal(parsed.kind,'morning-greeting');
  assert.equal(parsed.title,MORNING_GREETING_TITLE);
  const options=notificationOptions(parsed);
  assert.equal(options.tag,GREETING_TAG_PREFIX+raw.job_id);
  assert.deepEqual(options.actions,[]);
  assert.deepEqual(options.data,{expiresAt:expiry});
  assert.equal(isLittleCarePushTag(options.tag),true);
  assert.equal(isLittleCarePushTag(REMINDER_TAG_PREFIX+raw.job_id),true);
  assert.equal(isLittleCarePushTag('other-app'),false);
});

test('greeting expires within five minutes and cannot carry a medicine action token',()=>{
  const morning=Date.parse('2026-12-25T02:30:00Z');
  const expiry=new Date(morning+5*60_000).toISOString();
  const greeting=morningGreetingData(raw.job_id,expiry,morning);
  assert.ok(greeting);
  assert.equal(parsePushData(greeting,morning+5*60_000),null);
  assert.equal(parsePushData({...greeting,action_token:'a'.repeat(64)},morning),null);
  assert.equal(parsePushData({...greeting,expires_at:new Date(morning+6*60_000).toISOString()},morning),null);
  assert.equal(morningGreetingData(raw.job_id,expiry,morning+5*60_000),null);
  assert.equal(morningGreetingData('invalid',expiry,morning),null);
  assert.equal(morningGreetingData(raw.job_id,new Date(morning+6*60_000).toISOString(),morning),null);
});
