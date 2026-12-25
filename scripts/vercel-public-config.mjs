import { requireSupabaseConfig } from '../src/services/supabase/config.ts';
import { requireFirebaseConfig } from '../src/services/firebase/config.ts';

/** The only values authorized for the static frontend deployment. */
export const publicVercelNames = [
  'VITE_APP_MODE','VITE_SUPABASE_URL','VITE_SUPABASE_PUBLISHABLE_KEY',
  'VITE_FIREBASE_API_KEY','VITE_FIREBASE_AUTH_DOMAIN','VITE_FIREBASE_PROJECT_ID',
  'VITE_FIREBASE_STORAGE_BUCKET','VITE_FIREBASE_MESSAGING_SENDER_ID','VITE_FIREBASE_APP_ID',
  'VITE_FIREBASE_VAPID_PUBLIC_KEY',
];

export function publicVercelEnvironment(env) {
  if(env.VITE_APP_MODE!=='cloud') throw new Error('Vercel requires VITE_APP_MODE=cloud. Demo mode must never be deployed.');
  requireSupabaseConfig(env);requireFirebaseConfig(env);
  return Object.fromEntries(publicVercelNames.map(name=>{
    const value=env[name]?.trim();
    if(!value) throw new Error('Missing '+name);
    return [name,value];
  }));
}
