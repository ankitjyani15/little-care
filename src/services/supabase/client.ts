import { createClient } from '@supabase/supabase-js';
import { requireSupabaseConfig } from './config';

let cloudClient: ReturnType<typeof createClient> | undefined;

export function createCloudClient() {
  if (cloudClient) return cloudClient;
  const config = requireSupabaseConfig(import.meta.env);
  cloudClient = createClient(config.url, config.publishableKey, {
    auth: {
      persistSession: true, autoRefreshToken: true, detectSessionInUrl: false,
      storageKey: 'little-care:private-auth:v1',
    },
  });
  return cloudClient;
}

