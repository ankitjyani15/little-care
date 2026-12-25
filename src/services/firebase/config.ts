interface FirebaseEnv {
  VITE_FIREBASE_API_KEY?: string;
  VITE_FIREBASE_AUTH_DOMAIN?: string;
  VITE_FIREBASE_PROJECT_ID?: string;
  VITE_FIREBASE_STORAGE_BUCKET?: string;
  VITE_FIREBASE_MESSAGING_SENDER_ID?: string;
  VITE_FIREBASE_APP_ID?: string;
  VITE_FIREBASE_VAPID_PUBLIC_KEY?: string;
}
export function requireFirebaseConfig(env: FirebaseEnv) {
  const apiKey=env.VITE_FIREBASE_API_KEY?.trim();
  const authDomain=env.VITE_FIREBASE_AUTH_DOMAIN?.trim();
  const projectId=env.VITE_FIREBASE_PROJECT_ID?.trim();
  const storageBucket=env.VITE_FIREBASE_STORAGE_BUCKET?.trim();
  const messagingSenderId=env.VITE_FIREBASE_MESSAGING_SENDER_ID?.trim();
  const appId=env.VITE_FIREBASE_APP_ID?.trim();
  const vapidKey=env.VITE_FIREBASE_VAPID_PUBLIC_KEY?.trim();
  if (!apiKey || !/^AIza[A-Za-z0-9_-]+$/.test(apiKey) || !projectId || !/^[a-z][a-z0-9-]+$/.test(projectId)
    || authDomain!==projectId+'.firebaseapp.com' || !storageBucket || !messagingSenderId || !/^\d+$/.test(messagingSenderId)
    || !appId?.startsWith('1:'+messagingSenderId+':web:') || !vapidKey || !/^[A-Za-z0-9_-]{87}$/.test(vapidKey)) {
    throw new Error('Firebase public configuration is incomplete or invalid.');
  }
  return { firebaseConfig:{apiKey,authDomain,projectId,storageBucket,messagingSenderId,appId},vapidKey };
}
