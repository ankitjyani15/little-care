/** Server-only runtime helpers. Never print provider response bodies or credentials. */
export function requiredEnv(name: string): string {
  const value = Deno.env.get(name)?.trim();
  if (!value) throw new Error('Server configuration unavailable.');
  return value;
}

export async function rpc(name: string, args: Record<string, unknown> = {}): Promise<unknown> {
  const origin = requiredEnv('SUPABASE_URL');
  const secretKeys = Deno.env.get('SUPABASE_SECRET_KEYS');
  const newKey = secretKeys ? JSON.parse(secretKeys).default as string | undefined : undefined;
  const key = newKey || requiredEnv('SUPABASE_SERVICE_ROLE_KEY');
  const headers: Record<string,string> = { apikey: key, 'Content-Type': 'application/json' };
  if (!newKey) headers.Authorization = 'Bearer ' + key;
  const response = await fetch(new URL('/rest/v1/rpc/' + name, origin), {
    method: 'POST', headers, body: JSON.stringify(args), signal: AbortSignal.timeout(12_000), redirect: 'error',
  });
  if (!response.ok) throw new Error('Database operation failed.');
  const body=await response.text();
  return body ? JSON.parse(body) : null;
}

export function equalSecret(a: string, b: string): boolean {
  const left = new TextEncoder().encode(a), right = new TextEncoder().encode(b);
  let diff = left.length ^ right.length;
  for (let i=0; i<Math.max(left.length,right.length); i++) diff |= (left[i] ?? 0) ^ (right[i] ?? 0);
  return diff === 0;
}

export function json(value: unknown, status=200, extra: Record<string,string>={}) {
  return new Response(JSON.stringify(value), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': 'no-store', ...extra } });
}

