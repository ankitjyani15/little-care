import { useEffect, useRef, useState } from 'react';
import { onMessage } from 'firebase/messaging';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { WorkerState } from './capabilities';
import type { NotificationPermissionState } from '../types/reminder.types';
import { deviceKey, markBound, messagingClient, parsePushStatus, registrationFID, revokeDevice, type PushStatus } from '../services/firebase/client';
import { closePushNotifications, displayPush } from '../services/firebase/displayPush';
import { setPushAllowed } from '../services/firebase/deviceConsent';

export function useCloudPush(client:SupabaseClient|undefined,worker:WorkerState,permission:NotificationPermissionState,
  enabled:boolean,online:boolean,loaded:boolean) {
  const [status,setStatus]=useState<PushStatus|null>(null);
  const [busy,setBusy]=useState(false);
  const [feedback,setFeedback]=useState('');
  const [failed,setFailed]=useState(false);
  const guard=useRef(false);
  const lastFIDRefresh=useRef(0);
  const ready=worker==='ready'&&permission==='granted';
  useEffect(()=>{
    if(!client||!loaded) return;
    let live=true;
    const refresh=async()=>{
      if(guard.current||!navigator.onLine) return;
      guard.current=true;
      try{
        const key=deviceKey();
        const result=await client.rpc('lc_push_status',{p_device_key:key});
        if(result.error) throw new Error('Notification database setup is unavailable.');
        let next=parsePushStatus(result.data);
        if(next.connected&&ready&&enabled&&Date.now()-lastFIDRefresh.current>24*60*60_000){
          // Refresh only the currently authorized device. Never switch devices automatically.
          const fid=await registrationFID();
          const result=await client.rpc('lc_register_push_device',{p_device_key:key,p_fid:fid,p_switch:false});
          if(result.error) throw new Error('Device registration could not be refreshed.');
          next=parsePushStatus(result.data); lastFIDRefresh.current=Date.now();
        }
        if(!live) return;
        markBound(next.connected);
        await setPushAllowed(next.connected&&ready&&enabled);
        if(next.connected&&permission==='denied'){
          await revokeDevice(client);
          next={...next,connected:false};
        }
        if(live){setStatus(next);setFailed(false);}
      }catch{
        if(live){setFailed(true);setFeedback('Device status could not be verified. Check the Firebase and Supabase setup.');}
        await setPushAllowed(false).catch(()=>undefined);
      }finally{guard.current=false;}
    };
    void refresh();
    const onFocus=()=>{if(!document.hidden) void refresh();};
    window.addEventListener('focus',onFocus);
    window.addEventListener('online',onFocus);
    const timer=window.setInterval(onFocus,60_000);
    return()=>{live=false;window.clearInterval(timer);window.removeEventListener('focus',onFocus);window.removeEventListener('online',onFocus);};
  },[client,loaded,ready,enabled,permission,online]);

  useEffect(()=>{
    if(!client||!ready) return;
    let live=true;
    let unsubscribe: (()=>void)|undefined;
    void messagingClient().then(messaging=>{
      if(!live) return;
      unsubscribe=onMessage(messaging,payload=>{
        void navigator.serviceWorker.getRegistration('/').then(registration=>{
          if(live&&registration?.active) return displayPush(registration,payload.data);
        }).catch(()=>undefined);
      });
    }).catch(()=>undefined);
    return()=>{live=false;unsubscribe?.();};
  },[client,ready]);

  async function suspend() {
    if(!client) return;
    await setPushAllowed(false).catch(()=>undefined);
    await closePushNotifications();
  }

  async function connect() {
    if(!client||!ready||!enabled||!online||guard.current) return;
    guard.current=true;setBusy(true);setFeedback('');setFailed(false);
    try {
      const fid=await registrationFID();
      const result=await client.rpc('lc_register_push_device',{p_device_key:deviceKey(),p_fid:fid,p_switch:true});
      if(result.error) throw new Error('Could not connect this device.');
      const next=parsePushStatus(result.data);
      if(!next.connected) throw new Error('Device connection was not confirmed.');
      markBound(true);await setPushAllowed(true);lastFIDRefresh.current=Date.now();setStatus(next);
      setFeedback('This device is connected for medicine reminders.');
    } catch {
      await setPushAllowed(false).catch(()=>undefined);
      setFailed(true);setFeedback('Could not connect this device. Check permission and Firebase setup, then retry.');
    } finally {guard.current=false;setBusy(false);}
  }
  async function disconnect() {
    if(!client||guard.current||!online) return;
    guard.current=true;setBusy(true);setFeedback('');
    try{await revokeDevice(client);setStatus(current=>current?{...current,connected:false}:current);setFeedback('Device disconnected.');setFailed(false);}
    catch{setFailed(true);setFeedback('Could not disconnect from the server. Retry when connected.');}
    finally{guard.current=false;setBusy(false);}
  }
  async function setNames(value:boolean) {
    if(!client||guard.current||!online) return;
    guard.current=true;setBusy(true);setFeedback('');
    try{
      const result=await client.rpc('lc_set_notification_names',{p_enabled:value});
      if(result.error||typeof result.data!=='boolean') throw new Error('Could not save privacy preference.');
      setStatus(current=>current?{...current,namesEnabled:value}:current);
      if(!value) await closePushNotifications();
      setFailed(false);setFeedback(value?'Medicine names may appear on your lock screen.':'Medicine names will be hidden in new reminders.');
    }catch{setFailed(true);setFeedback('Could not save your privacy preference.');}
    finally{guard.current=false;setBusy(false);}
  }
  return {status,busy,feedback,failed,ready,connect,disconnect,setNames,suspend};
}
export type CloudPushController=ReturnType<typeof useCloudPush>;
