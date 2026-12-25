import { initializeApp } from 'firebase/app';
import { getMessaging, onBackgroundMessage } from 'firebase/messaging/sw';
import { requireFirebaseConfig } from '../services/firebase/config';
import { requireSupabaseConfig } from '../services/supabase/config';
import { displayPush } from '../services/firebase/displayPush';
import { isLittleCarePushTag, REMINDER_TAG_PREFIX } from '../services/firebase/pushPayload';

interface WorkerClient { url:string; focus():Promise<unknown>; postMessage(data:unknown):void }
interface ClickEvent { notification:Notification; action:string; waitUntil(promise:Promise<unknown>):void; stopImmediatePropagation():void }
interface WorkerPort {
  registration:ServiceWorkerRegistration;
  location:{origin:string};
  clients:{matchAll(options:unknown):Promise<WorkerClient[]>;openWindow(url:string):Promise<unknown>};
  addEventListener(type:'notificationclick', listener:(event:ClickEvent)=>void):void;
}
const worker=globalThis as unknown as WorkerPort;
const config=requireSupabaseConfig(import.meta.env);

async function openHome() {
  const clients=await worker.clients.matchAll({type:'window',includeUncontrolled:true});
  const home=clients.find(client=>{
    const url=new URL(client.url);
    return url.origin===worker.location.origin&&(url.pathname==='/'||url.pathname==='/index.html');
  });
  if(home) await home.focus(); else await worker.clients.openWindow('/');
}

// Register before getMessaging so Firebase's default click listener cannot override our safe actions.
worker.addEventListener('notificationclick',event=>{
  if(!isLittleCarePushTag(event.notification.tag)) return;
  event.stopImmediatePropagation();
  event.notification.close();
  event.waitUntil((async()=>{
    if(event.notification.tag.startsWith(REMINDER_TAG_PREFIX)&&(event.action==='taken'||event.action==='snooze')){
      const data=event.notification.data as {token?:unknown;expiresAt?:unknown}|null;
      if(data&&typeof data.token==='string'&&/^[a-f0-9]{64}$/.test(data.token)&&typeof data.expiresAt==='string'&&Date.parse(data.expiresAt)>Date.now()){
        try{
          const response=await fetch(config.url+'/functions/v1/notification-action',{
            method:'POST',headers:{'Content-Type':'application/json',apikey:config.publishableKey},
            body:JSON.stringify({token:data.token,action:event.action}),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(10_000),
          });
          if(response.ok){
            const clients=await worker.clients.matchAll({type:'window',includeUncontrolled:true});
            clients.forEach(client=>client.postMessage({type:'little-care-reminder-changed'}));
            return;
          }
        }catch{ /* When unavailable, open the authenticated schedule rather than queueing a secret action. */ }
      }
    }
    await openHome();
  })());
});
const {firebaseConfig}=requireFirebaseConfig(import.meta.env);
if ('PushManager' in globalThis && 'indexedDB' in globalThis && 'Notification' in globalThis) {
  const messaging=getMessaging(initializeApp(firebaseConfig,'little-care-fcm'));
  onBackgroundMessage(messaging,payload=>displayPush(worker.registration,payload.data));
}

