import { isPushAllowed } from './deviceConsent.ts';
import { notificationOptions, parsePushData, isLittleCarePushTag } from './pushPayload.ts';

export async function displayPush(registration:ServiceWorkerRegistration, value:unknown) {
  const payload=parsePushData(value);
  if(!payload || !await isPushAllowed()) return;
  const options=notificationOptions(payload);
  if((await registration.getNotifications({tag:options.tag})).length) return;
  if(!await isPushAllowed()) return;
  await registration.showNotification(payload.title,options);
}

export async function closePushNotifications(registration?:ServiceWorkerRegistration) {
  try {
    const reg=registration??await navigator.serviceWorker.getRegistration('/');
    if(!reg) return;
    const notifications=await reg.getNotifications();
    notifications.filter(n=>isLittleCarePushTag(n.tag)).forEach(n=>n.close());
  } catch { /* Already delivered OS notifications may not be available. */ }
}

