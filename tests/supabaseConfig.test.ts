import assert from 'node:assert/strict';
import { test } from 'node:test';
import { requireSupabaseConfig, checkSupabaseConnection } from '../src/services/supabase/config.ts';

const fakeEnv = {
  VITE_SUPABASE_URL: 'https://fictionalproject.supabase.co/',
  VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_fictional-only-not-a-real-key',
};

test('Supabase config normalizes a hosted URL and accepts only public key', () => {
  assert.deepEqual(requireSupabaseConfig(fakeEnv), {
    url: 'https://fictionalproject.supabase.co',
    publishableKey: fakeEnv.VITE_SUPABASE_PUBLISHABLE_KEY,
  });
  for (const key of ['sb_secret_fake', 'fake-jwt', '']) {
    assert.throws(() => requireSupabaseConfig({ ...fakeEnv, VITE_SUPABASE_PUBLISHABLE_KEY: key }));
  }
});

test('Supabase config rejects missing or unsafe endpoints', () => {
  for (const url of ['', 'http://fictionalproject.supabase.co', 'https://supabase.co.evil.invalid',
    'https://fictionalproject.supabase.co/private', 'https://user@fictionalproject.supabase.co',
    'https://fictionalproject.supabase.co/?foo=bar', 'https://fictionalproject.supabase.co:8080']) {
    assert.throws(() => requireSupabaseConfig({ ...fakeEnv, VITE_SUPABASE_URL: url }));
  }
});

test('gateway check uses only the publishable API key and reads Auth settings', async () => {
  const config = requireSupabaseConfig(fakeEnv);
  await checkSupabaseConnection(config, async (url, init) => {
    assert.equal(url, 'https://fictionalproject.supabase.co/auth/v1/settings');
    assert.equal(init?.method, 'GET');
    assert.equal(init?.redirect, 'error');
    assert.equal(init?.cache, 'no-store');
    assert.deepEqual(init?.headers, { apikey: config.publishableKey, Accept: 'application/json' });
    return Response.json({ external: { email: true } });
  });
});

test('gateway check rejects HTTP errors, unexpected body and network failures', async () => {
  const config = requireSupabaseConfig(fakeEnv);
  await assert.rejects(checkSupabaseConnection(config, async () => new Response(null, { status: 401 })));
  await assert.rejects(checkSupabaseConnection(config, async () => Response.json({ unrelated: true })));
  await assert.rejects(checkSupabaseConnection(config, async () => { throw new Error('network unavailable'); }));
});
