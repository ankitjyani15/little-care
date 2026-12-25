export interface SupabasePublicConfig {
  url: string;
  publishableKey: string;
}

export interface SupabaseEnv {
  VITE_SUPABASE_URL?: string;
  VITE_SUPABASE_PUBLISHABLE_KEY?: string;
}

/** Public hosted project only. This is not permission to read protected records. */
export function requireSupabaseConfig(env: SupabaseEnv): SupabasePublicConfig {
  const url = env.VITE_SUPABASE_URL?.trim();
  const publishableKey = env.VITE_SUPABASE_PUBLISHABLE_KEY?.trim();
  if (!url || !publishableKey) throw new Error('Supabase public configuration is incomplete.');
  let parsed: URL;
  try { parsed = new URL(url); }
  catch { throw new Error('Supabase Project URL is invalid.'); }
  if (
    parsed.protocol !== 'https:' ||
    !/^[a-z0-9]+\.supabase\.co$/.test(parsed.hostname) ||
    parsed.port || parsed.username || parsed.password ||
    parsed.pathname !== '/' || parsed.search || parsed.hash
  ) throw new Error('Use the HTTPS hosted Supabase Project URL.');
  if (!/^sb_publishable_[A-Za-z0-9_-]+$/.test(publishableKey)) {
    throw new Error('Use a Supabase publishable key, never a server secret.');
  }
  return { url: parsed.origin, publishableKey };
}

/** Read-only gateway probe; it never authenticates a person or accesses medicine data. */
export async function checkSupabaseConnection(
  config: SupabasePublicConfig,
  request: typeof fetch = globalThis.fetch,
): Promise<void> {
  const response = await request(`${config.url}/auth/v1/settings`, {
    method: 'GET',
    headers: { apikey: config.publishableKey, Accept: 'application/json' },
    cache: 'no-store',
    redirect: 'error',
    signal: AbortSignal.timeout(12_000),
  });
  if (!response.ok) throw new Error(`Supabase gateway returned HTTP ${response.status}.`);
  const settings: unknown = await response.json();
  if (!settings || typeof settings !== 'object' || !('external' in settings)) {
    throw new Error('Supabase gateway did not return the expected Auth settings.');
  }
}
