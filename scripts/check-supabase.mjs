import process from 'node:process';
import { requireSupabaseConfig, checkSupabaseConnection } from '../src/services/supabase/config.ts';

try {
  const config = requireSupabaseConfig(process.env);
  await checkSupabaseConnection(config);
  process.stdout.write('Supabase public gateway reachable. Database migration, authentication and RLS are not verified by this check.\n');
} catch (error) {
  const message = error instanceof Error ? error.message : 'Unknown connection error.';
  process.stderr.write(`Supabase check failed: ${message}. Verify project URL/key, project status and network/DNS.\n`);
  process.exitCode = 1;
}
