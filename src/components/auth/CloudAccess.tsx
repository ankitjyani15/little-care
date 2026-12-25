import { useEffect, useMemo, useState, type FormEvent } from 'react';
import type { Session, SupabaseClient } from '@supabase/supabase-js';
import { createCloudClient } from '../../services/supabase/client';
import { CloudMedicineRepository } from '../../services/supabase/cloudMedicineRepository';
import { Home } from '../../pages/Home';
import { revokeDevice } from '../../services/firebase/client';

function AccessScreen({ title, message, children }: { title: string; message: string; children?: React.ReactNode }) {
  return <main className="private-access">
    <div className="private-access-inner">
      <img className="private-access-icon" src="/icons/icon-192.png" alt="" width={56} height={56} />
      <p className="private-access-brand">Little Care</p>
      <h1>{title}</h1><p className="private-access-description">{message}</p>
      {children}
    </div>
  </main>;
}

function SignIn({ client }: { client: SupabaseClient }) {
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  async function signIn(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (busy) return;
    setBusy(true); setError('');
    try {
      const result = await client.auth.signInWithPassword({ email: email.trim(), password });
      if (result.error) setError('Could not sign in. Check your details and internet connection.');
    } catch { setError('Could not connect. Please try again.'); }
    finally { setBusy(false); setPassword(''); }
  }
  return <AccessScreen title="Welcome, Lakshu" message="Sign in once to keep your medicine schedule private.">
    <form className="medicine-form private-access-form" onSubmit={signIn}>
      <div className="form-field"><label htmlFor="private-email">Email</label><input id="private-email" className="field-input" type="email" autoComplete="username" required value={email} onChange={event => setEmail(event.target.value)} /></div>
      <div className="form-field"><label htmlFor="private-password">Password</label><input id="private-password" className="field-input" type="password" autoComplete="current-password" required value={password} onChange={event => setPassword(event.target.value)} /></div>
      {error && <p className="field-error" role="alert">{error}</p>}
      <button type="submit" className="primary-button" disabled={busy}>{busy ? 'Signing in…' : 'Sign in'}</button>
    </form>
    <p className="private-access-help">This is a private app. Only the invited account can access a schedule.</p>
  </AccessScreen>;
}

function SignedIn({ client, session }: { client: SupabaseClient; session: Session }) {
  const repository = useMemo(() => new CloudMedicineRepository((name, args) => client.rpc(name, args), session.user.id), [client, session.user.id]);
  const [error, setError] = useState('');
  const [signingOut, setSigningOut] = useState(false);
  async function signOut() {
    if (signingOut) return;
    setSigningOut(true); setError('');
    try {
      await revokeDevice(client, true);
      const result = await client.auth.signOut({ scope: 'local' });
      if (result.error) setError('Could not sign out. Retry when connected.');
    } catch { setError('Could not verify device disconnection. Reconnect and try signing out again.'); }
    finally { setSigningOut(false); }
  }
  return <Home cloudRepository={repository} pushClient={client} onSignOut={signOut} signOutBusy={signingOut} signOutError={error} />;
}

function CloudSession({ client }: { client: SupabaseClient }) {
  const [session, setSession] = useState<Session | null | undefined>(undefined);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    const { data: { subscription } } = client.auth.onAuthStateChange((_event, current) => {
      if (live) { setSession(current); setError(''); }
    });
    void client.auth.getSession().then(({ error }) => {
      if (live && error) setError('Could not restore your private session. Please reload when connected.');
    }).catch(() => { if (live) setError('Could not restore your private session. Please reload when connected.'); });
    return () => { live = false; subscription.unsubscribe(); };
  }, [client]);
  if (error) return <AccessScreen title="Connection unavailable" message={error}><button type="button" className="primary-button" onClick={() => window.location.reload()}>Try again</button></AccessScreen>;
  if (session === undefined) return <AccessScreen title="Opening Little Care" message="Checking your private session…" />;
  if (!session) return <SignIn client={client} />;
  return <SignedIn key={session.user.id} client={client} session={session} />;
}

export function CloudAccess() {
  const [setup] = useState(() => {
    try { return { client: createCloudClient() }; }
    catch { return { error: 'Cloud configuration is incomplete. Contact the app owner.' }; }
  });
  if (!setup.client) return <AccessScreen title="Setup required" message={setup.error ?? 'Cloud configuration is unavailable.'} />;
  return <CloudSession client={setup.client} />;
}

