const DB='little-care-push-consent-v1';
const STORE='settings';
function open(): Promise<IDBDatabase> {
  return new Promise((resolve,reject)=>{
    const request=indexedDB.open(DB,1);
    request.onupgradeneeded=()=>request.result.createObjectStore(STORE);
    request.onsuccess=()=>resolve(request.result);
    request.onerror=()=>reject(new Error('Device consent storage unavailable.'));
    request.onblocked=()=>reject(new Error('Device consent storage unavailable.'));
  });
}
export async function setPushAllowed(allowed:boolean): Promise<void> {
  const db=await open();
  try {
    await new Promise<void>((resolve,reject)=>{
      const tx=db.transaction(STORE,'readwrite');
      tx.objectStore(STORE).put(allowed,'allowed');
      tx.oncomplete=()=>resolve();
      tx.onerror=()=>reject(new Error('Could not save device consent.'));
      tx.onabort=()=>reject(new Error('Could not save device consent.'));
    });
  } finally { db.close(); }
}
export async function isPushAllowed(): Promise<boolean> {
  try {
    const db=await open();
    try {
      return await new Promise<boolean>((resolve,reject)=>{
        const req=db.transaction(STORE,'readonly').objectStore(STORE).get('allowed');
        req.onsuccess=()=>resolve(req.result===true);
        req.onerror=()=>reject();
      });
    } finally { db.close(); }
  } catch { return false; }
}
