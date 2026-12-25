import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { publicVercelEnvironment, publicVercelNames } from '../scripts/vercel-public-config.mjs';

const config={
  VITE_APP_MODE:'cloud', VITE_SUPABASE_URL:'https://fictional.supabase.co', VITE_SUPABASE_PUBLISHABLE_KEY:'sb_publishable_fake',
  VITE_FIREBASE_API_KEY:'AIzaFakePublicOnly', VITE_FIREBASE_AUTH_DOMAIN:'fictional-project.firebaseapp.com',
  VITE_FIREBASE_PROJECT_ID:'fictional-project', VITE_FIREBASE_STORAGE_BUCKET:'fictional-project.firebasestorage.app',
  VITE_FIREBASE_MESSAGING_SENDER_ID:'123456', VITE_FIREBASE_APP_ID:'1:123456:web:fake',VITE_FIREBASE_VAPID_PUBLIC_KEY:'B'.repeat(87),
};

test('Vercel config allowlists public variables only, not local server credentials',()=>{
  const result=publicVercelEnvironment({...config,FIREBASE_SERVICE_ACCOUNT_JSON:'private',REMINDER_CRON_SECRET:'private',SUPABASE_SERVICE_ROLE_KEY:'private'});
  assert.deepEqual(Object.keys(result),publicVercelNames);
  assert.equal(Object.keys(result).length,10);
  assert.equal('FIREBASE_SERVICE_ACCOUNT_JSON' in result,false);
  assert.equal('REMINDER_CRON_SECRET' in result,false);
  assert.equal('SUPABASE_SERVICE_ROLE_KEY' in result,false);
});

test('Vercel configuration fails closed with demo, missing mode, or missing public cloud config',()=>{
  assert.throws(()=>publicVercelEnvironment({...config,VITE_APP_MODE:'demo'}));
  assert.throws(()=>publicVercelEnvironment({...config,VITE_APP_MODE:undefined}));
  assert.throws(()=>publicVercelEnvironment({...config,VITE_FIREBASE_VAPID_PUBLIC_KEY:''}));
});

test('Vercel deployment uses cloud build guard, static dist and a noncached root worker',()=>{
  const vercel=JSON.parse(readFileSync(new URL('../vercel.json',import.meta.url),'utf8').replace(/^\uFEFF/,''));
  assert.equal(vercel.framework,'vite');
  assert.equal(vercel.buildCommand,'npm run build:vercel');
  assert.equal(vercel.outputDirectory,'dist');
  assert.ok(vercel.headers.find((route:{source:string})=>route.source==='/sw.js').headers.some((entry:{key:string;value:string})=>entry.key==='Cache-Control'&&entry.value.includes('no-store')));
  const ignore=readFileSync(new URL('../.vercelignore',import.meta.url),'utf8');
  for(const path of ['.env','.env.*','/supabase/','**/*firebase-adminsdk*.json']) assert.ok(ignore.split(/\r?\n/).includes(path));
});

test('Vercel excludes only the root Supabase backend, not frontend Supabase services',()=>{
  const rules=readFileSync(new URL('../.vercelignore',import.meta.url),'utf8').split(/\r?\n/).map(rule=>rule.trim());
  assert.ok(rules.includes('/supabase/'));
  for(const rule of ['supabase','supabase/','**/supabase','**/supabase/','**/supabase/**','src/services/supabase','src/services/supabase/']) {
    assert.ok(!rules.includes(rule),`Deployment must not exclude frontend Supabase code: ${rule}`);
  }
});
