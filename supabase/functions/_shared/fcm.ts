import { requiredEnv } from './runtime.ts';

interface ServiceAccount { project_id: string; client_email: string; private_key: string }
const encoder = new TextEncoder();
const base64url = (bytes: Uint8Array) => btoa(String.fromCharCode(...bytes)).replaceAll('+','-').replaceAll('/','_').replace(/=+$/,'');
const encode = (value: unknown) => base64url(encoder.encode(JSON.stringify(value)));
let cached: { token: string; expires: number; projectId: string } | undefined;
export async function fcmCredential() {
  if (cached && cached.expires > Date.now() + 60_000) return cached;
  const account = JSON.parse(requiredEnv('FIREBASE_SERVICE_ACCOUNT_JSON')) as Partial<ServiceAccount>;
  if (typeof account.project_id !== 'string' || !/^[a-z][a-z0-9-]{4,62}$/.test(account.project_id) ||
      typeof account.client_email !== 'string' || !account.client_email.endsWith('.gserviceaccount.com') ||
      typeof account.private_key !== 'string' || !account.private_key.includes('BEGIN PRIVATE KEY')) throw new Error('Invalid Firebase server configuration.');
  const expectedProject = Deno.env.get('FIREBASE_PROJECT_ID')?.trim();
  if (!expectedProject || account.project_id !== expectedProject) throw new Error('Firebase project mismatch.');
  const pem = account.private_key.replace(/-----BEGIN PRIVATE KEY-----|-----END PRIVATE KEY-----|\s/g,'');
  const pkcs8 = Uint8Array.from(atob(pem), c=>c.charCodeAt(0));
  const key = await crypto.subtle.importKey('pkcs8',pkcs8,{name:'RSASSA-PKCS1-v1_5',hash:'SHA-256'},false,['sign']);
  const now = Math.floor(Date.now()/1000);
  const assertion = encode({ alg:'RS256', typ:'JWT' }) + '.' + encode({
    iss: account.client_email, scope:'https://www.googleapis.com/auth/firebase.messaging',
    aud:'https://oauth2.googleapis.com/token', iat:now, exp:now+3600,
  });
  const signature = await crypto.subtle.sign('RSASSA-PKCS1-v1_5',key,encoder.encode(assertion));
  const response = await fetch('https://oauth2.googleapis.com/token',{
    method:'POST',headers:{'Content-Type':'application/x-www-form-urlencoded'},
    body:new URLSearchParams({grant_type:'urn:ietf:params:oauth:grant-type:jwt-bearer',assertion:assertion+'.'+base64url(new Uint8Array(signature))}),
    redirect:'error',signal:AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error('Firebase authorization failed.');
  const result = await response.json() as { access_token?: string; expires_in?: number };
  if (!result.access_token || typeof result.expires_in !== 'number') throw new Error('Firebase authorization failed.');
  cached = { token:result.access_token, expires:Date.now()+result.expires_in*1000,projectId:account.project_id };
  return cached;
}

export type SendOutcome = 'accepted' | 'unregistered' | 'retry' | 'rejected' | 'unknown';
export async function sendPush(credential: Awaited<ReturnType<typeof fcmCredential>>, fid: string, data: Record<string,string>): Promise<{ outcome: SendOutcome; retrySeconds?: number }> {
  // Data-only message prevents FCM auto-display plus a duplicate custom-worker display.
  try {
    const response = await fetch('https://fcm.googleapis.com/v1/projects/'+encodeURIComponent(credential.projectId)+'/messages:send',{
      method:'POST',headers:{Authorization:'Bearer '+credential.token,'Content-Type':'application/json'},
      body:JSON.stringify({message:{fid,data,webpush:{headers:{TTL:'120',Urgency:'high'}}}}),
      redirect:'error',signal:AbortSignal.timeout(12_000),
    });
    if (response.ok) return {outcome:'accepted'};
    const result = await response.json().catch(()=>null) as {error?:{details?:{errorCode?:string}[]}} | null;
    if (result?.error?.details?.some(detail=>detail.errorCode==='UNREGISTERED')) return {outcome:'unregistered'};
    if (response.status===429 || response.status===503) {
      const retry = response.headers.get('Retry-After');
      const seconds = retry && /^\d+$/.test(retry) ? Number(retry) : retry ? Math.ceil((Date.parse(retry)-Date.now())/1000) : 60;
      return {outcome:'retry',retrySeconds:Number.isFinite(seconds)?Math.max(60,Math.min(seconds,600)):60};
    }
    return {outcome:'rejected'};
  } catch {
    // A timeout may have occurred AFTER provider acceptance. Never resend it.
    return {outcome:'unknown'};
  }
}

