import { getApps, initializeApp } from 'firebase/app';
import { getMessaging, isSupported, onRegistered, register, unregister, type Messaging } from 'firebase/messaging';
import type { SupabaseClient } from '@supabase/supabase-js';
import { requireFirebaseConfig } from './config';
import { setPushAllowed } from './deviceConsent';
import { closePushNotifications } from './displayPush';

const KEY='little-care:push-device-key:v1';
const BOUND='little-care:push-bound:v1';
export function deviceKey():string {
  const existing=localStorage.getItem(KEY);
  if(existing&&/^[a-f0-9-]{36}$/.test(existing)) return existing;
  const value=crypto.randomUUID(); localStorage.setItem(KEY,value); return value;
}
export function markBound(bound:boolean) { if(bound) localStorage.setItem(BOUND,'1'); else localStorage.removeItem(BOUND); }
export async function messagingClient():Promise<Messaging> {
  if(!await isSupported()) throw new Error('Background notifications are not supported by this browser.');
  const {firebaseConfig}=requireFirebaseConfig(import.meta.env);
  const app=getApps().find(a=>a.name==='little-care-fcm')??initializeApp(firebaseConfig,'little-care-fcm');
  return getMessaging(app);
}

export async function registrationFID():Promise<string> {
  const registration=await navigator.serviceWorker.getRegistration('/');
  if(!registration?.active||Notification.permission!=='granted') throw new Error('Enable notification permission first.');
  const messaging=await messagingClient();
  const {vapidKey}=requireFirebaseConfig(import.meta.env);
  return new Promise((resolve,reject)=>{
    let settled=false;
    const finish=(fid?:string,error?:unknown)=>{
      if(settled) return;
      settled=true; clearTimeout(timer); unsubscribe();
      if(fid&&/^[A-Za-z0-9_-]{22}$/.test(fid)) resolve(fid);
      else reject(error??new Error('Firebase registration unavailable.'));
    };
    const unsubscribe=onRegistered(messaging,fid=>finish(fid));
    const timer=window.setTimeout(()=>finish(undefined,new Error('Firebase registration timed out.')),18_000);
    void register(messaging,{vapidKey,serviceWorkerRegistration:registration}).catch(error=>finish(undefined,error));
  });
}

export interface PushStatus { connected:boolean; otherDevice:boolean; namesEnabled:boolean }
export function parsePushStatus(value:unknown):PushStatus {
  if(!value||typeof value!=='object') throw new Error('Invalid device status.');
  const status=value as Partial<PushStatus>;
  if(typeof status.connected!=='boolean'||typeof status.otherDevice!=='boolean'||typeof status.namesEnabled!=='boolean') throw new Error('Invalid device status.');
  return {connected:status.connected,otherDevice:status.otherDevice,namesEnabled:status.namesEnabled};
}
export async function revokeDevice(client:SupabaseClient,onlyIfBound=false):Promise<void> {
  // Suppress already queued visible alerts immediately, independently of remote availability.
  await setPushAllowed(false).catch(()=>undefined);
  await closePushNotifications();
  const key=localStorage.getItem(KEY);
  if(!key||(onlyIfBound&&localStorage.getItem(BOUND)!=='1')) return;
  const result=await client.rpc('lc_revoke_push_device',{p_device_key:key});
  if(result.error) throw new Error('Could not disconnect this device. Retry when connected.');
  markBound(false);
  try { await unregister(await messagingClient()); } catch { /* Server authorization is already revoked. */ }
}
